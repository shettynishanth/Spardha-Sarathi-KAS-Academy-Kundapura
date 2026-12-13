import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { recordAuditLog } from "@/lib/audit/logger";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError } from "@/lib/auth/session";
import {
  canAccessBranch,
  hasNonPortalPermission,
  type AuthContext,
} from "@/lib/auth/scope";
import { DomainError } from "@/lib/db/status";
import { isValidUuid } from "@/lib/validations/ids";
import type {
  ExamRegistrationStatusValue,
  ExamResultStatusValue,
  ExamTypeValue,
} from "@/lib/validations/stage4d";
import {
  examMarksBulkDraftSchema,
  examMarksSubmitSchema,
  examSubjectMarksSubmitSchema,
  validateMarksAgainstSubjectMax,
  type ExamMarksBulkDraftInput,
  type ExamMarkStatusValue,
  type ExamSubjectMarksSubmitInput,
} from "@/lib/validations/stage4d-phase5";
import { lockExaminationInTx } from "./examination-phase4";
import {
  canFacultyAccessRegisteredStudentInExam,
  evaluateExaminationMarksSubmissionReadiness,
  evaluateExamMarkEditPolicy,
  evaluateFacultyExamSubjectAccess,
  evaluateOptimisticMarkVersion,
  evaluateSubjectMarksReadiness,
  resolveExamMarksActorCapabilities,
  type ExamMarksActorCapabilities,
  type FacultyBatchAssignmentForExam,
  type SubjectMarksReadinessResult,
} from "./examination-marks-scope";

export interface LockedExamSubjectRow {
  id: string;
  examination_id: string;
  institute_id: string;
  subject_code: string;
  subject_name: string;
  max_marks: Prisma.Decimal | number | string;
  passing_marks: Prisma.Decimal | number | string;
}

interface LockedExamMarkRow {
  id: string;
  registration_id: string;
  student_id: string;
  status: ExamMarkStatusValue;
  marks_obtained: Prisma.Decimal | number | string | null;
  remarks: string | null;
  is_draft: boolean;
  updated_at: Date;
}

interface StudentEnrollmentScopeRow {
  branchId: string;
  academicYearId: string | null;
  courseId: string | null;
  batchId: string | null;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  isCurrent: boolean;
  status: string;
}

export interface ExamMarkRosterRowDto {
  registrationId: string;
  studentId: string;
  admissionNumber: string;
  rollNumber: string | null;
  studentName: string;
  batch: { id: string; code: string; name: string } | null;
  mark: {
    id: string;
    status: ExamMarkStatusValue;
    marksObtained: number | null;
    remarks: string | null;
    isDraft: boolean;
    enteredBy: { id: string; fullName: string };
    submittedBy: { id: string; fullName: string } | null;
    submittedAt: string | null;
    lastCorrectedBy: { id: string; fullName: string } | null;
    lastCorrectionReason: string | null;
    lastCorrectedAt: string | null;
    updatedAt: string;
  } | null;
}

export interface ExamSubjectWorkspaceItem {
  id: string;
  subjectCode: string;
  subjectName: string;
  maxMarks: number;
  passingMarks: number;
  examDate: string;
  displayOrder: number;
  facultyAllowed: boolean;
  readiness: SubjectMarksReadinessResult;
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function isUniqueViolation(err: unknown): boolean {
  return (
    Boolean(err) &&
    typeof err === "object" &&
    (err as { code?: unknown }).code === "P2002"
  );
}

export function assertNonPortalMarksEntryActor(
  ctx: Pick<AuthContext, "roles" | "permissions">
) {
  if (!hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_MARKS_ENTRY)) {
    throw new AuthorizationError(
      "Forbidden: missing non-portal examination marks-entry permission.",
      403
    );
  }
}

async function loadFacultyAssignmentsForActor(
  db: Pick<Prisma.TransactionClient, "facultyBatchAssignment">,
  ctx: Pick<AuthContext, "facultyId" | "instituteId">
): Promise<FacultyBatchAssignmentForExam[]> {
  if (!ctx.facultyId) {
    return [];
  }
  const rows = await db.facultyBatchAssignment.findMany({
    where: {
      facultyId: ctx.facultyId,
      batch: { instituteId: ctx.instituteId },
    },
    select: {
      batchId: true,
      subject: true,
      batch: {
        select: {
          branchId: true,
          academicYearId: true,
          courseId: true,
        },
      },
    },
  });

  return rows.map((r) => ({
    batchId: r.batchId,
    branchId: r.batch.branchId,
    academicYearId: r.batch.academicYearId,
    courseId: r.batch.courseId,
    subject: r.subject,
  }));
}

function extractStudentEligibleBatchIdsForExam(
  student: {
    batchId: string | null;
    enrollmentHistory: StudentEnrollmentScopeRow[];
  },
  exam: {
    branchId: string;
    academicYearId: string;
    courseId: string;
    startDateIso: string;
    endDateIso: string;
  }
): string[] {
  const matchedBatchIds = new Set<string>();

  for (const row of student.enrollmentHistory) {
    if (!row.batchId) continue;
    if (row.branchId !== exam.branchId) continue;
    if (row.academicYearId !== exam.academicYearId) continue;
    if (row.courseId !== exam.courseId) continue;

    const fromIso = toIsoDate(row.effectiveFrom);
    const toIso = row.effectiveTo ? toIsoDate(row.effectiveTo) : null;

    if (row.status === "WITHDRAWN" && !toIso) continue;
    if (
      !row.isCurrent &&
      !toIso &&
      (row.status === "TRANSFERRED" || row.status === "WITHDRAWN")
    ) {
      continue;
    }
    if (fromIso > exam.endDateIso) continue;
    if (toIso && exam.startDateIso >= toIso) continue;

    matchedBatchIds.add(row.batchId);
  }

  if (matchedBatchIds.size > 0) {
    return Array.from(matchedBatchIds);
  }

  return student.batchId ? [student.batchId] : [];
}

export async function lockExamSubjectInTx(
  tx: Prisma.TransactionClient,
  examSubjectId: string,
  examinationId: string,
  instituteId: string
): Promise<LockedExamSubjectRow> {
  const rows = await tx.$queryRaw<LockedExamSubjectRow[]>`
    SELECT
      "id",
      "examination_id",
      "institute_id",
      "subject_code",
      "subject_name",
      "max_marks",
      "passing_marks"
    FROM "exam_subjects"
    WHERE "id" = ${examSubjectId}::uuid
      AND "examination_id" = ${examinationId}::uuid
      AND "institute_id" = ${instituteId}::uuid
    FOR UPDATE
  `;

  const locked = rows[0];
  if (!locked || locked.institute_id !== instituteId) {
    throw new DomainError("Examination subject not found.");
  }

  return locked;
}

async function lockExistingMarksForSubjectInTx(
  tx: Prisma.TransactionClient,
  examSubjectId: string,
  examinationId: string,
  instituteId: string
): Promise<LockedExamMarkRow[]> {
  return tx.$queryRaw<LockedExamMarkRow[]>`
    SELECT
      "id",
      "registration_id",
      "student_id",
      "status"::text AS "status",
      "marks_obtained",
      "remarks",
      "is_draft",
      "updated_at"
    FROM "exam_marks"
    WHERE "exam_subject_id" = ${examSubjectId}::uuid
      AND "examination_id" = ${examinationId}::uuid
      AND "institute_id" = ${instituteId}::uuid
    ORDER BY "id" ASC
    FOR UPDATE
  `;
}

export async function getExamMarksWorkspace(
  ctx: AuthContext,
  examinationId: string,
  examSubjectId?: string
) {
  const caps = resolveExamMarksActorCapabilities(ctx);
  if (caps.isPortalOnlyView || !caps.canViewMarks) {
    throw new AuthorizationError(
      "Forbidden: missing non-portal examination marks access permission.",
      403
    );
  }

  if (!isValidUuid(examinationId)) {
    return { status: "NOT_FOUND" as const };
  }
  if (examSubjectId && !isValidUuid(examSubjectId)) {
    throw new DomainError("Invalid examination subject identifier.");
  }

  const examination = await prisma.examination.findUnique({
    where: { id: examinationId },
    select: {
      id: true,
      instituteId: true,
      branchId: true,
      academicYearId: true,
      courseId: true,
      batchId: true,
      code: true,
      name: true,
      examType: true,
      startDate: true,
      endDate: true,
      isActive: true,
      resultStatus: true,
      branch: { select: { id: true, code: true, name: true } },
      academicYear: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, title: true } },
      batch: { select: { id: true, code: true, name: true } },
      subjects: {
        orderBy: [{ displayOrder: "asc" }, { examDate: "asc" }, { startTime: "asc" }],
        select: {
          id: true,
          subjectCode: true,
          subjectName: true,
          maxMarks: true,
          passingMarks: true,
          examDate: true,
          displayOrder: true,
        },
      },
    },
  });

  if (!examination || examination.instituteId !== ctx.instituteId) {
    return { status: "NOT_FOUND" as const };
  }

  if (!canAccessBranch(ctx, examination.branchId)) {
    return { status: "FORBIDDEN" as const };
  }

  const facultyAssignments = caps.requiresFacultyAssignmentFilter
    ? await loadFacultyAssignmentsForActor(prisma, ctx)
    : [];

  const subjectAccessById = new Map<
    string,
    ReturnType<typeof evaluateFacultyExamSubjectAccess>
  >();

  for (const subj of examination.subjects) {
    const access = evaluateFacultyExamSubjectAccess({
      actorInstituteId: ctx.instituteId,
      actorFacultyId: ctx.facultyId,
      actorCanAccessExamBranch: true,
      capabilities: caps,
      examination: {
        instituteId: examination.instituteId,
        branchId: examination.branchId,
        academicYearId: examination.academicYearId,
        courseId: examination.courseId,
        batchId: examination.batchId,
      },
      examSubject: {
        subjectCode: subj.subjectCode,
        subjectName: subj.subjectName,
      },
      facultyAssignments,
    });
    subjectAccessById.set(subj.id, access);
  }

  if (caps.requiresFacultyAssignmentFilter) {
    if (examSubjectId) {
      const targetSubjectExists = examination.subjects.some(
        (s) => s.id === examSubjectId
      );
      if (!targetSubjectExists) {
        return { status: "NOT_FOUND" as const };
      }
      if (!subjectAccessById.get(examSubjectId)?.allowed) {
        return { status: "FORBIDDEN" as const };
      }
    } else if (
      examination.subjects.length > 0 &&
      !examination.subjects.some((s) => subjectAccessById.get(s.id)?.allowed)
    ) {
      return { status: "FORBIDDEN" as const };
    }
  }

  if (
    examSubjectId &&
    !examination.subjects.some((s) => s.id === examSubjectId)
  ) {
    return { status: "NOT_FOUND" as const };
  }

  const [activeRegistrations, allMarks] = await Promise.all([
    prisma.examRegistration.findMany({
      where: {
        examinationId: examination.id,
        instituteId: ctx.instituteId,
        branchId: examination.branchId,
        status: "REGISTERED",
        student: { deletedAt: null },
      },
      orderBy: [
        { student: { user: { fullName: "asc" } } },
        { student: { admissionNumber: "asc" } },
      ],
      select: {
        id: true,
        studentId: true,
        status: true,
        student: {
          select: {
            id: true,
            admissionNumber: true,
            rollNumber: true,
            batchId: true,
            user: { select: { fullName: true } },
            batch: { select: { id: true, code: true, name: true } },
            enrollmentHistory: {
              select: {
                branchId: true,
                academicYearId: true,
                courseId: true,
                batchId: true,
                effectiveFrom: true,
                effectiveTo: true,
                isCurrent: true,
                status: true,
              },
            },
          },
        },
      },
    }),
    prisma.examMark.findMany({
      where: {
        examinationId: examination.id,
        instituteId: ctx.instituteId,
      },
      select: {
        id: true,
        examSubjectId: true,
        registrationId: true,
        studentId: true,
        status: true,
        marksObtained: true,
        remarks: true,
        isDraft: true,
        submittedAt: true,
        lastCorrectionReason: true,
        lastCorrectedAt: true,
        updatedAt: true,
        enteredBy: { select: { id: true, fullName: true } },
        submittedBy: { select: { id: true, fullName: true } },
        lastCorrectedBy: { select: { id: true, fullName: true } },
      },
    }),
  ]);

  const examWindow = {
    branchId: examination.branchId,
    academicYearId: examination.academicYearId,
    courseId: examination.courseId,
    startDateIso: toIsoDate(examination.startDate),
    endDateIso: toIsoDate(examination.endDate),
  };

  const regEligibleBatchIds = new Map(
    activeRegistrations.map((reg) => [
      reg.id,
      extractStudentEligibleBatchIdsForExam(reg.student, examWindow),
    ])
  );

  const visibleSubjects = examination.subjects.filter(
    (s) => subjectAccessById.get(s.id)?.allowed
  );

  const selectedSubject =
    (examSubjectId
      ? visibleSubjects.find((s) => s.id === examSubjectId)
      : visibleSubjects[0]) ?? null;

  let hasUnassignedBatchOutstandingMarks = false;
  const assignedBatchSet = new Set<string>();
  for (const subj of visibleSubjects) {
    const restricted = subjectAccessById.get(subj.id)?.restrictedBatchIds;
    if (restricted) {
      for (const bId of restricted) assignedBatchSet.add(bId);
    }
  }

  const subjectSummaries: ExamSubjectWorkspaceItem[] = visibleSubjects.map(
    (subj) => {
      const access = subjectAccessById.get(subj.id)!;
      const scopedRegs = activeRegistrations.filter((reg) =>
        canFacultyAccessRegisteredStudentInExam({
          restrictedBatchIds: access.restrictedBatchIds,
          examBatchId: examination.batchId,
          studentEligibleBatchIds: regEligibleBatchIds.get(reg.id) ?? [],
        })
      );
      const scopedRegIds = new Set(scopedRegs.map((r) => r.id));
      const subjectMarks = allMarks.filter((m) => m.examSubjectId === subj.id);
      const scopedMarks = subjectMarks.filter((m) =>
        scopedRegIds.has(m.registrationId)
      );

      const readiness = evaluateSubjectMarksReadiness({
        registrations: scopedRegs.map((r) => ({
          id: r.id,
          studentId: r.studentId,
          status: r.status,
        })),
        marks: scopedMarks.map((m) => ({
          registrationId: m.registrationId,
          studentId: m.studentId,
          status: m.status,
          marksObtained:
            m.marksObtained !== null ? Number(m.marksObtained) : null,
          isDraft: m.isDraft,
        })),
      });

      return {
        id: subj.id,
        subjectCode: subj.subjectCode,
        subjectName: subj.subjectName,
        maxMarks: Number(subj.maxMarks),
        passingMarks: Number(subj.passingMarks),
        examDate: toIsoDate(subj.examDate),
        displayOrder: subj.displayOrder,
        facultyAllowed: access.allowed,
        readiness,
      };
    }
  );

  if (caps.requiresFacultyAssignmentFilter) {
    // Verify whether any subject (or unassigned batch in course-wide exam) still has incomplete/unsubmitted marks
    for (const subj of examination.subjects) {
      const subjMarks = allMarks.filter((m) => m.examSubjectId === subj.id);
      const fullReadiness = evaluateSubjectMarksReadiness({
        registrations: activeRegistrations.map((r) => ({
          id: r.id,
          studentId: r.studentId,
          status: r.status,
        })),
        marks: subjMarks.map((m) => ({
          registrationId: m.registrationId,
          studentId: m.studentId,
          status: m.status,
          marksObtained:
            m.marksObtained !== null ? Number(m.marksObtained) : null,
          isDraft: m.isDraft,
        })),
      });
      if (fullReadiness.progressStatus !== "SUBMITTED") {
        const subjectVisible = subjectAccessById.get(subj.id)?.allowed ?? false;
        if (!subjectVisible || examination.batchId === null) {
          hasUnassignedBatchOutstandingMarks = true;
          break;
        }
      }
    }
  }

  let roster: ExamMarkRosterRowDto[] = [];
  let selectedReadiness: SubjectMarksReadinessResult | null = null;

  if (selectedSubject) {
    const selectedAccess = subjectAccessById.get(selectedSubject.id)!;
    const selectedRegs = activeRegistrations.filter((reg) =>
      canFacultyAccessRegisteredStudentInExam({
        restrictedBatchIds: selectedAccess.restrictedBatchIds,
        examBatchId: examination.batchId,
        studentEligibleBatchIds: regEligibleBatchIds.get(reg.id) ?? [],
      })
    );
    const markByRegId = new Map(
      allMarks
        .filter((m) => m.examSubjectId === selectedSubject.id)
        .map((m) => [m.registrationId, m])
    );

    roster = selectedRegs.map((reg) => {
      const mark = markByRegId.get(reg.id) ?? null;
      return {
        registrationId: reg.id,
        studentId: reg.studentId,
        admissionNumber: reg.student.admissionNumber,
        rollNumber: reg.student.rollNumber,
        studentName: reg.student.user.fullName,
        batch: reg.student.batch,
        mark: mark
          ? {
              id: mark.id,
              status: mark.status,
              marksObtained:
                mark.marksObtained !== null ? Number(mark.marksObtained) : null,
              remarks: mark.remarks,
              isDraft: mark.isDraft,
              enteredBy: mark.enteredBy,
              submittedBy: mark.submittedBy,
              submittedAt: mark.submittedAt
                ? mark.submittedAt.toISOString()
                : null,
              lastCorrectedBy: mark.lastCorrectedBy,
              lastCorrectionReason: mark.lastCorrectionReason,
              lastCorrectedAt: mark.lastCorrectedAt
                ? mark.lastCorrectedAt.toISOString()
                : null,
              updatedAt: mark.updatedAt.toISOString(),
            }
          : null,
      };
    });

    selectedReadiness =
      subjectSummaries.find((s) => s.id === selectedSubject.id)?.readiness ??
      null;
  }

  const examSubmissionCheck = evaluateExaminationMarksSubmissionReadiness({
    resultStatus: examination.resultStatus,
    isActive: examination.isActive,
    capabilities: caps,
    subjects: subjectSummaries.map((s) => ({
      subjectId: s.id,
      subjectCode: s.subjectCode,
      readiness: s.readiness,
    })),
    hasUnassignedBatchOutstandingMarks,
  });

  return {
    status: "OK" as const,
    examination: {
      id: examination.id,
      code: examination.code,
      name: examination.name,
      examType: examination.examType as ExamTypeValue,
      startDate: toIsoDate(examination.startDate),
      endDate: toIsoDate(examination.endDate),
      isActive: examination.isActive,
      resultStatus: examination.resultStatus as ExamResultStatusValue,
      branch: examination.branch,
      academicYear: examination.academicYear,
      course: examination.course,
      batch: examination.batch,
    },
    capabilities: caps,
    facultyScope: {
      isFacultyRestricted: caps.requiresFacultyAssignmentFilter,
      assignedBatchIds: caps.requiresFacultyAssignmentFilter
        ? Array.from(assignedBatchSet)
        : null,
      hasUnassignedBatchOutstandingMarks,
    },
    subjects: subjectSummaries,
    selectedSubjectId: selectedSubject?.id ?? null,
    selectedSubjectReadiness: selectedReadiness,
    missingMarksCount: selectedReadiness?.missingCount ?? 0,
    canSubmitExamination: examSubmissionCheck.allowed,
    examSubmissionBlockReason: examSubmissionCheck.reason ?? null,
    roster,
  };
}

export async function saveDraftExamMarks(
  ctx: AuthContext,
  input: ExamMarksBulkDraftInput
) {
  assertNonPortalMarksEntryActor(ctx);
  const caps: ExamMarksActorCapabilities = resolveExamMarksActorCapabilities(ctx);

  const parsed = examMarksBulkDraftSchema.safeParse(input);
  if (!parsed.success) {
    const firstError =
      parsed.error.issues[0]?.message ?? "Invalid draft marks entry payload.";
    throw new DomainError(firstError);
  }
  const data = parsed.data;

  let txResult: {
    examinationCode: string;
    branchId: string;
    subjectCode: string;
    createdCount: number;
    updatedCount: number;
    savedCount: number;
  };

  try {
    txResult = await prisma.$transaction(async (tx) => {
      const lockedExam = await lockExaminationInTx(
        tx,
        data.examinationId,
        ctx.instituteId
      );

      if (!canAccessBranch(ctx, lockedExam.branch_id)) {
        throw new AuthorizationError(
          "Forbidden: you do not have access to this examination's branch.",
          403
        );
      }

      if (!lockedExam.is_active) {
        throw new DomainError(
          "Cannot enter or update draft marks for an inactive examination."
        );
      }

      const baseEditPolicy = evaluateExamMarkEditPolicy({
        resultStatus: lockedExam.result_status,
        operation: "DRAFT_SAVE",
        capabilities: caps,
      });
      if (!baseEditPolicy.allowed) {
        throw new DomainError(
          baseEditPolicy.reason ??
            "Draft mark edits are not permitted in this examination status."
        );
      }

      const lockedSubject = await lockExamSubjectInTx(
        tx,
        data.examSubjectId,
        lockedExam.id,
        ctx.instituteId
      );
      const subjectMaxMarks = Number(lockedSubject.max_marks);

      let facultyRestrictedBatchIds: string[] | null = null;
      if (caps.requiresFacultyAssignmentFilter) {
        const facultyAssignments = await loadFacultyAssignmentsForActor(
          tx,
          ctx
        );
        const access = evaluateFacultyExamSubjectAccess({
          actorInstituteId: ctx.instituteId,
          actorFacultyId: ctx.facultyId,
          actorCanAccessExamBranch: true,
          capabilities: caps,
          examination: {
            instituteId: lockedExam.institute_id,
            branchId: lockedExam.branch_id,
            academicYearId: lockedExam.academic_year_id,
            courseId: lockedExam.course_id,
            batchId: lockedExam.batch_id,
          },
          examSubject: {
            subjectCode: lockedSubject.subject_code,
            subjectName: lockedSubject.subject_name,
          },
          facultyAssignments,
        });
        if (!access.allowed) {
          throw new AuthorizationError(
            access.reason ?? "Forbidden: subject is outside your faculty scope.",
            403
          );
        }
        facultyRestrictedBatchIds = access.restrictedBatchIds;
      }

      const registrationIds = data.entries.map((e) => e.registrationId);

      const [registrations, lockedExistingMarks] = await Promise.all([
        tx.examRegistration.findMany({
          where: {
            examinationId: lockedExam.id,
            instituteId: ctx.instituteId,
            branchId: lockedExam.branch_id,
            id: { in: registrationIds },
          },
          select: {
            id: true,
            studentId: true,
            status: true,
            student: {
              select: {
                id: true,
                instituteId: true,
                deletedAt: true,
                batchId: true,
                enrollmentHistory: {
                  select: {
                    branchId: true,
                    academicYearId: true,
                    courseId: true,
                    batchId: true,
                    effectiveFrom: true,
                    effectiveTo: true,
                    isCurrent: true,
                    status: true,
                  },
                },
              },
            },
          },
        }),
        lockExistingMarksForSubjectInTx(
          tx,
          lockedSubject.id,
          lockedExam.id,
          ctx.instituteId
        ),
      ]);

      const regById = new Map(registrations.map((r) => [r.id, r]));
      const existingByRegId = new Map(
        lockedExistingMarks.map((m) => [m.registration_id, m])
      );
      const existingByStudentId = new Map(
        lockedExistingMarks.map((m) => [m.student_id, m])
      );

      const examWindow = {
        branchId: lockedExam.branch_id,
        academicYearId: lockedExam.academic_year_id,
        courseId: lockedExam.course_id,
        startDateIso: toIsoDate(lockedExam.start_date),
        endDateIso: toIsoDate(lockedExam.end_date),
      };

      const toCreate: Array<{
        registrationId: string;
        studentId: string;
        status: ExamMarkStatusValue;
        marksObtained: number | null;
        remarks: string | null;
      }> = [];
      const toUpdate: Array<{
        id: string;
        status: ExamMarkStatusValue;
        marksObtained: number | null;
        remarks: string | null;
      }> = [];

      for (const entry of data.entries) {
        const reg = regById.get(entry.registrationId);
        if (!reg || reg.studentId !== entry.studentId) {
          throw new DomainError(
            "One or more selected students do not match an examination registration."
          );
        }
        if (reg.status !== "REGISTERED") {
          throw new DomainError(
            "Cancelled registrations cannot receive examination marks."
          );
        }
        if (
          reg.student.instituteId !== ctx.instituteId ||
          reg.student.deletedAt !== null
        ) {
          throw new DomainError(
            "Deleted or foreign-institute students cannot receive examination marks."
          );
        }

        if (facultyRestrictedBatchIds !== null) {
          const studentBatchIds = extractStudentEligibleBatchIdsForExam(
            reg.student,
            examWindow
          );
          if (
            !canFacultyAccessRegisteredStudentInExam({
              restrictedBatchIds: facultyRestrictedBatchIds,
              examBatchId: lockedExam.batch_id,
              studentEligibleBatchIds: studentBatchIds,
            })
          ) {
            throw new AuthorizationError(
              "Forbidden: cannot enter marks for students outside your assigned batch.",
              403
            );
          }
        }

        const existingMark =
          existingByRegId.get(reg.id) ??
          existingByStudentId.get(reg.studentId) ??
          null;

        const rowPolicy = evaluateExamMarkEditPolicy({
          resultStatus: lockedExam.result_status,
          operation: "DRAFT_SAVE",
          capabilities: caps,
          subjectMaxMarks,
          candidateMark: {
            status: entry.status,
            marksObtained: entry.marksObtained,
            existingIsDraft: existingMark ? existingMark.is_draft : null,
          },
        });
        if (!rowPolicy.allowed) {
          throw new DomainError(
            rowPolicy.reason ?? "Mark entry violates examination rules."
          );
        }

        const maxCheck = validateMarksAgainstSubjectMax(
          entry.marksObtained,
          subjectMaxMarks
        );
        if (!maxCheck.valid) {
          throw new DomainError(maxCheck.reason ?? "Marks exceed maximum.");
        }

        const versionCheck = evaluateOptimisticMarkVersion({
          existingUpdatedAt: existingMark ? existingMark.updated_at : null,
          expectedUpdatedAt: entry.expectedUpdatedAt,
        });
        if (!versionCheck.valid) {
          throw new DomainError(
            versionCheck.reason ??
              "Stale mark version detected. Refresh and retry."
          );
        }

        if (existingMark) {
          toUpdate.push({
            id: existingMark.id,
            status: entry.status,
            marksObtained: entry.marksObtained,
            remarks: entry.remarks ?? null,
          });
        } else {
          toCreate.push({
            registrationId: reg.id,
            studentId: reg.studentId,
            status: entry.status,
            marksObtained: entry.marksObtained,
            remarks: entry.remarks ?? null,
          });
        }
      }

      if (toCreate.length > 0) {
        await tx.examMark.createMany({
          data: toCreate.map((item) => ({
            examinationId: lockedExam.id,
            examSubjectId: lockedSubject.id,
            registrationId: item.registrationId,
            instituteId: ctx.instituteId,
            studentId: item.studentId,
            status: item.status,
            marksObtained: item.marksObtained,
            remarks: item.remarks,
            isDraft: true,
            enteredById: ctx.userId,
          })),
        });
      }

      for (const item of toUpdate) {
        await tx.examMark.update({
          where: { id: item.id },
          data: {
            status: item.status,
            marksObtained: item.marksObtained,
            remarks: item.remarks,
            isDraft: true,
          },
        });
      }

      return {
        examinationCode: lockedExam.code,
        branchId: lockedExam.branch_id,
        subjectCode: lockedSubject.subject_code,
        createdCount: toCreate.length,
        updatedCount: toUpdate.length,
        savedCount: toCreate.length + toUpdate.length,
      };
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new DomainError(
        "Duplicate mark conflict detected for one or more students. Refresh and try again."
      );
    }
    throw err;
  }

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_MARKS_DRAFT_SAVED",
    entityType: "ExamMark",
    entityId: data.examSubjectId,
    metadata: {
      examinationId: data.examinationId,
      examinationCode: txResult.examinationCode,
      examSubjectId: data.examSubjectId,
      subjectCode: txResult.subjectCode,
      createdCount: txResult.createdCount,
      updatedCount: txResult.updatedCount,
      savedCount: txResult.savedCount,
    },
  });

  return txResult;
}

export async function submitSubjectExamMarks(
  ctx: AuthContext,
  input: ExamSubjectMarksSubmitInput
) {
  assertNonPortalMarksEntryActor(ctx);
  const caps: ExamMarksActorCapabilities = resolveExamMarksActorCapabilities(ctx);

  const parsed = examSubjectMarksSubmitSchema.safeParse(input);
  if (!parsed.success) {
    const firstError =
      parsed.error.issues[0]?.message ??
      "Invalid subject marks submission request.";
    throw new DomainError(firstError);
  }
  const data = parsed.data;

  const txResult = await prisma.$transaction(async (tx) => {
    const lockedExam = await lockExaminationInTx(
      tx,
      data.examinationId,
      ctx.instituteId
    );

    if (!canAccessBranch(ctx, lockedExam.branch_id)) {
      throw new AuthorizationError(
        "Forbidden: you do not have access to this examination's branch.",
        403
      );
    }

    if (!lockedExam.is_active) {
      throw new DomainError(
        "Cannot submit subject marks for an inactive examination."
      );
    }

    if (lockedExam.result_status !== "DRAFT") {
      throw new DomainError(
        `Subject marks can only be submitted while examination workflow status is 'DRAFT' (current: '${lockedExam.result_status}').`
      );
    }

    const lockedSubject = await lockExamSubjectInTx(
      tx,
      data.examSubjectId,
      lockedExam.id,
      ctx.instituteId
    );

    if (caps.requiresFacultyAssignmentFilter) {
      const facultyAssignments = await loadFacultyAssignmentsForActor(tx, ctx);
      const access = evaluateFacultyExamSubjectAccess({
        actorInstituteId: ctx.instituteId,
        actorFacultyId: ctx.facultyId,
        actorCanAccessExamBranch: true,
        capabilities: caps,
        examination: {
          instituteId: lockedExam.institute_id,
          branchId: lockedExam.branch_id,
          academicYearId: lockedExam.academic_year_id,
          courseId: lockedExam.course_id,
          batchId: lockedExam.batch_id,
        },
        examSubject: {
          subjectCode: lockedSubject.subject_code,
          subjectName: lockedSubject.subject_name,
        },
        facultyAssignments,
      });
      if (!access.allowed) {
        throw new AuthorizationError(
          access.reason ?? "Forbidden: subject is outside your faculty scope.",
          403
        );
      }
    }

    const [activeRegistrations, lockedMarks] = await Promise.all([
      tx.examRegistration.findMany({
        where: {
          examinationId: lockedExam.id,
          instituteId: ctx.instituteId,
          branchId: lockedExam.branch_id,
          status: "REGISTERED",
          student: { deletedAt: null },
        },
        select: {
          id: true,
          studentId: true,
          status: true,
        },
      }),
      lockExistingMarksForSubjectInTx(
        tx,
        lockedSubject.id,
        lockedExam.id,
        ctx.instituteId
      ),
    ]);

    const readiness = evaluateSubjectMarksReadiness({
      registrations: activeRegistrations.map((r) => ({
        id: r.id,
        studentId: r.studentId,
        status: r.status as ExamRegistrationStatusValue,
      })),
      marks: lockedMarks.map((m) => ({
        registrationId: m.registration_id,
        studentId: m.student_id,
        status: m.status,
        marksObtained:
          m.marks_obtained !== null ? Number(m.marks_obtained) : null,
        isDraft: m.is_draft,
      })),
    });

    if (readiness.registeredCount === 0) {
      throw new DomainError(
        readiness.reason ??
          "Cannot submit marks for a subject with zero active registered students."
      );
    }

    if (readiness.progressStatus === "SUBMITTED") {
      throw new DomainError(
        `Subject '${lockedSubject.subject_code}' marks have already been submitted.`
      );
    }

    if (!readiness.isComplete || !readiness.canSubmitSubject) {
      throw new DomainError(
        readiness.reason ??
          `Cannot submit subject '${lockedSubject.subject_code}': missing or incomplete marks remain.`
      );
    }

    const activeRegIds = activeRegistrations.map((r) => r.id);
    const now = new Date();

    const submitRes = await tx.examMark.updateMany({
      where: {
        examinationId: lockedExam.id,
        examSubjectId: lockedSubject.id,
        instituteId: ctx.instituteId,
        registrationId: { in: activeRegIds },
        isDraft: true,
      },
      data: {
        isDraft: false,
        submittedById: ctx.userId,
        submittedAt: now,
      },
    });

    if (submitRes.count === 0) {
      throw new DomainError(
        `Subject '${lockedSubject.subject_code}' marks have already been submitted.`
      );
    }

    return {
      examinationId: lockedExam.id,
      examinationCode: lockedExam.code,
      branchId: lockedExam.branch_id,
      examSubjectId: lockedSubject.id,
      subjectCode: lockedSubject.subject_code,
      submittedCount: submitRes.count,
      registeredCount: readiness.registeredCount,
      submittedAt: now.toISOString(),
    };
  });

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_SUBJECT_MARKS_SUBMITTED",
    entityType: "ExamSubject",
    entityId: txResult.examSubjectId,
    metadata: {
      examinationId: txResult.examinationId,
      examinationCode: txResult.examinationCode,
      examSubjectId: txResult.examSubjectId,
      subjectCode: txResult.subjectCode,
      submittedCount: txResult.submittedCount,
      registeredCount: txResult.registeredCount,
      submittedAt: txResult.submittedAt,
    },
  });

  return txResult;
}

export async function submitExaminationMarks(
  ctx: AuthContext,
  examinationId: string,
  reason?: string
) {
  assertNonPortalMarksEntryActor(ctx);
  const caps: ExamMarksActorCapabilities = resolveExamMarksActorCapabilities(ctx);

  const parsed = examMarksSubmitSchema.safeParse({ examinationId, reason });
  if (!parsed.success) {
    const firstError =
      parsed.error.issues[0]?.message ??
      "Invalid examination marks submission request.";
    throw new DomainError(firstError);
  }
  const data = parsed.data;

  const txResult = await prisma.$transaction(async (tx) => {
    const lockedExam = await lockExaminationInTx(
      tx,
      data.examinationId,
      ctx.instituteId
    );

    if (!canAccessBranch(ctx, lockedExam.branch_id)) {
      throw new AuthorizationError(
        "Forbidden: you do not have access to this examination's branch.",
        403
      );
    }

    if (lockedExam.result_status !== "DRAFT") {
      throw new DomainError(
        `Examination marks can only be submitted from 'DRAFT' status (current: '${lockedExam.result_status}').`
      );
    }

    // Lock all subjects in deterministic order under the examination lock before checking readiness
    const lockedSubjects = await tx.$queryRaw<LockedExamSubjectRow[]>`
      SELECT
        "id",
        "examination_id",
        "institute_id",
        "subject_code",
        "subject_name",
        "max_marks",
        "passing_marks"
      FROM "exam_subjects"
      WHERE "examination_id" = ${lockedExam.id}::uuid
        AND "institute_id" = ${ctx.instituteId}::uuid
      ORDER BY "id" ASC
      FOR UPDATE
    `;

    const [activeRegistrations, lockedMarks] = await Promise.all([
      tx.examRegistration.findMany({
        where: {
          examinationId: lockedExam.id,
          instituteId: ctx.instituteId,
          branchId: lockedExam.branch_id,
          status: "REGISTERED",
          student: { deletedAt: null },
        },
        select: {
          id: true,
          studentId: true,
          status: true,
          student: {
            select: {
              batchId: true,
              enrollmentHistory: {
                select: {
                  branchId: true,
                  academicYearId: true,
                  courseId: true,
                  batchId: true,
                  effectiveFrom: true,
                  effectiveTo: true,
                  isCurrent: true,
                  status: true,
                },
              },
            },
          },
        },
      }),
      tx.$queryRaw<
        Array<LockedExamMarkRow & { exam_subject_id: string }>
      >`
        SELECT
          "id",
          "exam_subject_id",
          "registration_id",
          "student_id",
          "status"::text AS "status",
          "marks_obtained",
          "remarks",
          "is_draft",
          "updated_at"
        FROM "exam_marks"
        WHERE "examination_id" = ${lockedExam.id}::uuid
          AND "institute_id" = ${ctx.instituteId}::uuid
        ORDER BY "id" ASC
        FOR UPDATE
      `,
    ]);

    const subjectReadinessList = lockedSubjects.map((subj) => {
      const subjMarks = lockedMarks.filter(
        (m) => m.exam_subject_id === subj.id
      );
      return {
        subjectId: subj.id,
        subjectCode: subj.subject_code,
        subjectName: subj.subject_name,
        readiness: evaluateSubjectMarksReadiness({
          registrations: activeRegistrations.map((r) => ({
            id: r.id,
            studentId: r.studentId,
            status: r.status as ExamRegistrationStatusValue,
          })),
          marks: subjMarks.map((m) => ({
            registrationId: m.registration_id,
            studentId: m.student_id,
            status: m.status,
            marksObtained:
              m.marks_obtained !== null ? Number(m.marks_obtained) : null,
            isDraft: m.is_draft,
          })),
        }),
      };
    });

    let hasUnassignedBatchOutstandingMarks = false;
    if (caps.requiresFacultyAssignmentFilter) {
      const facultyAssignments = await loadFacultyAssignmentsForActor(tx, ctx);
      const examWindow = {
        branchId: lockedExam.branch_id,
        academicYearId: lockedExam.academic_year_id,
        courseId: lockedExam.course_id,
        startDateIso: toIsoDate(lockedExam.start_date),
        endDateIso: toIsoDate(lockedExam.end_date),
      };

      let hasAnyAssignmentInExam = false;
      for (const s of subjectReadinessList) {
        const access = evaluateFacultyExamSubjectAccess({
          actorInstituteId: ctx.instituteId,
          actorFacultyId: ctx.facultyId,
          actorCanAccessExamBranch: true,
          capabilities: caps,
          examination: {
            instituteId: lockedExam.institute_id,
            branchId: lockedExam.branch_id,
            academicYearId: lockedExam.academic_year_id,
            courseId: lockedExam.course_id,
            batchId: lockedExam.batch_id,
          },
          examSubject: {
            subjectCode: s.subjectCode,
            subjectName: s.subjectName,
          },
          facultyAssignments,
        });

        if (access.allowed) {
          hasAnyAssignmentInExam = true;
          if (
            lockedExam.batch_id === null &&
            s.readiness.progressStatus !== "SUBMITTED"
          ) {
            // Check whether any incomplete/unsubmitted registration is outside this faculty's batches
            const hasOutsideReg = activeRegistrations.some((r) => {
              const stuBatchIds = extractStudentEligibleBatchIdsForExam(
                r.student,
                examWindow
              );
              return !canFacultyAccessRegisteredStudentInExam({
                restrictedBatchIds: access.restrictedBatchIds,
                examBatchId: null,
                studentEligibleBatchIds: stuBatchIds,
              });
            });
            if (hasOutsideReg) {
              hasUnassignedBatchOutstandingMarks = true;
            }
          }
        } else if (s.readiness.progressStatus !== "SUBMITTED") {
          hasUnassignedBatchOutstandingMarks = true;
        }
      }

      if (subjectReadinessList.length > 0 && !hasAnyAssignmentInExam) {
        throw new AuthorizationError(
          "Forbidden: you do not have faculty assignments for this examination.",
          403
        );
      }
    }

    const submissionCheck = evaluateExaminationMarksSubmissionReadiness({
      resultStatus: lockedExam.result_status,
      isActive: lockedExam.is_active,
      capabilities: caps,
      subjects: subjectReadinessList.map((s) => ({
        subjectId: s.subjectId,
        subjectCode: s.subjectCode,
        readiness: s.readiness,
      })),
      hasUnassignedBatchOutstandingMarks,
    });

    if (!submissionCheck.allowed) {
      throw new DomainError(
        submissionCheck.reason ??
          "Examination is not ready for marks submission."
      );
    }

    const now = new Date();
    const transitionReason =
      data.reason ?? "All examination subject marks submitted for review.";

    const updatedExam = await tx.examination.update({
      where: { id: lockedExam.id },
      data: {
        resultStatus: "MARKS_SUBMITTED",
        submittedById: ctx.userId,
        submittedAt: now,
        lastDecisionReason: transitionReason,
      },
      select: {
        id: true,
        code: true,
        branchId: true,
        resultStatus: true,
        submittedAt: true,
      },
    });

    const transition = await tx.examStatusTransitionHistory.create({
      data: {
        examinationId: lockedExam.id,
        previousStatus: lockedExam.result_status,
        newStatus: "MARKS_SUBMITTED",
        reason: transitionReason,
        actedById: ctx.userId,
        actedAt: now,
      },
      select: { id: true },
    });

    return {
      examinationId: updatedExam.id,
      examinationCode: updatedExam.code,
      branchId: updatedExam.branchId,
      resultStatus: updatedExam.resultStatus,
      submittedAt: now.toISOString(),
      transitionId: transition.id,
      subjectCount: subjectReadinessList.length,
      registeredStudentCount: activeRegistrations.length,
    };
  });

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_MARKS_SUBMITTED",
    entityType: "Examination",
    entityId: txResult.examinationId,
    metadata: {
      examinationId: txResult.examinationId,
      examinationCode: txResult.examinationCode,
      transitionId: txResult.transitionId,
      subjectCount: txResult.subjectCount,
      registeredStudentCount: txResult.registeredStudentCount,
      submittedAt: txResult.submittedAt,
      reason: data.reason ?? null,
    },
  });

  return txResult;
}
