import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { recordAuditLog } from "@/lib/audit/logger";
import { AuthorizationError } from "@/lib/auth/session";
import {
  canAccessBranch,
  type AuthContext,
} from "@/lib/auth/scope";
import { DomainError } from "@/lib/db/status";
import { isValidUuid } from "@/lib/validations/ids";
import {
  examSubjectCreateSchema,
  examSubjectReorderSchema,
  examSubjectUpdateSchema,
  formatUtcTimeHhMm,
  type ExamResultStatusValue,
  type ExamSubjectCreateInput,
  type ExamSubjectReorderInput,
  type ExamSubjectUpdateInput,
  type ExamTypeValue,
} from "@/lib/validations/stage4d";
import { assertNonPortalExamManager } from "./examinations";
import {
  detectSubjectScheduleOverlaps,
  evaluateExamSubjectEditPolicy,
  resolveExaminationActorCapabilities,
  validateSubjectDurationConsistency,
  validateSubjectExamDateWindow,
  validateSubjectReorderIds,
  type ScheduledSubjectSlot,
} from "./examination-scope";

type DbReadClient = Pick<
  Prisma.TransactionClient,
  "examination" | "examSubject" | "examRegistration"
>;

export interface LockedExaminationRow {
  id: string;
  institute_id: string;
  branch_id: string;
  academic_year_id: string;
  course_id: string;
  batch_id: string | null;
  code: string;
  name: string;
  start_date: Date;
  end_date: Date;
  registration_deadline: Date | null;
  is_active: boolean;
  result_status: ExamResultStatusValue;
}

export interface ExamSubjectDto {
  id: string;
  examinationId: string;
  subjectCode: string;
  subjectName: string;
  maxMarks: number;
  passingMarks: number;
  examDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  instructions: string | null;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface CrossExamTimetableConflict {
  examinationId: string;
  examinationCode: string;
  examinationName: string;
  examType: ExamTypeValue;
  batchId: string | null;
  batchCode: string | null;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  examDate: string;
  startTime: string;
  endTime: string;
  candidateSubjectId?: string;
  candidateSubjectCode?: string;
}

export interface ExamSummaryForSubjects {
  id: string;
  code: string;
  name: string;
  examType: ExamTypeValue;
  branchId: string;
  academicYearId: string;
  courseId: string;
  batchId: string | null;
  startDate: string;
  endDate: string;
  registrationDeadline: string | null;
  isActive: boolean;
  resultStatus: ExamResultStatusValue;
}

function parseUtcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function parseUtcTime(hhmm: string): Date {
  return new Date(`1970-01-01T${hhmm}:00.000Z`);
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

function serializeExamSubject(row: {
  id: string;
  examinationId: string;
  subjectCode: string;
  subjectName: string;
  maxMarks: Prisma.Decimal | number | string;
  passingMarks: Prisma.Decimal | number | string;
  examDate: Date;
  startTime: Date;
  endTime: Date;
  durationMinutes: number;
  instructions: string | null;
  displayOrder: number;
  createdAt: Date;
  updatedAt: Date;
}): ExamSubjectDto {
  return {
    id: row.id,
    examinationId: row.examinationId,
    subjectCode: row.subjectCode,
    subjectName: row.subjectName,
    maxMarks: Number(row.maxMarks),
    passingMarks: Number(row.passingMarks),
    examDate: toIsoDate(row.examDate),
    startTime: formatUtcTimeHhMm(row.startTime),
    endTime: formatUtcTimeHhMm(row.endTime),
    durationMinutes: row.durationMinutes,
    instructions: row.instructions,
    displayOrder: row.displayOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toScheduledSlot(subject: {
  id: string;
  subjectCode: string;
  subjectName: string;
  examDate: Date;
  startTime: Date;
  endTime: Date;
}): ScheduledSubjectSlot {
  return {
    id: subject.id,
    subjectCode: subject.subjectCode,
    subjectName: subject.subjectName,
    examDateIso: toIsoDate(subject.examDate),
    startTime: formatUtcTimeHhMm(subject.startTime),
    endTime: formatUtcTimeHhMm(subject.endTime),
  };
}

/**
 * Acquires a PostgreSQL `FOR UPDATE` row lock on the parent examination inside an active
 * transaction so concurrent subject creates/updates/deletes/reorders serialize cleanly
 * and cannot bypass same-examination schedule-overlap or workflow-status checks.
 */
export async function lockExaminationInTx(
  tx: Prisma.TransactionClient,
  examinationId: string,
  instituteId: string
): Promise<LockedExaminationRow> {
  const rows = await tx.$queryRaw<LockedExaminationRow[]>`
    SELECT
      "id",
      "institute_id",
      "branch_id",
      "academic_year_id",
      "course_id",
      "batch_id",
      "code",
      "name",
      "start_date",
      "end_date",
      "registration_deadline",
      "is_active",
      "result_status"::text AS "result_status"
    FROM "examinations"
    WHERE "id" = ${examinationId}::uuid
      AND "institute_id" = ${instituteId}::uuid
    FOR UPDATE
  `;

  const locked = rows[0];
  if (!locked || locked.institute_id !== instituteId) {
    throw new DomainError("Examination record not found.");
  }

  return locked;
}

async function findCrossExamTimetableConflicts(
  db: Pick<DbReadClient, "examSubject">,
  params: {
    examination: {
      id: string;
      instituteId: string;
      branchId: string;
      courseId: string;
      batchId: string | null;
    };
    subjectsToCheck: Array<{
      id?: string;
      subjectCode: string;
      examDateIso: string;
      startTime: string;
      endTime: string;
    }>;
  }
): Promise<CrossExamTimetableConflict[]> {
  const { examination, subjectsToCheck } = params;
  if (subjectsToCheck.length === 0) {
    return [];
  }

  const uniqueDates = Array.from(
    new Set(subjectsToCheck.map((s) => s.examDateIso))
  ).map(parseUtcDate);

  const sharedScopeFilter: Prisma.ExaminationWhereInput = examination.batchId
    ? {
        OR: [
          { batchId: examination.batchId },
          { courseId: examination.courseId, batchId: null },
        ],
      }
    : {
        courseId: examination.courseId,
      };

  const otherExamSubjects = await db.examSubject.findMany({
    where: {
      instituteId: examination.instituteId,
      examinationId: { not: examination.id },
      examDate: { in: uniqueDates },
      examination: {
        instituteId: examination.instituteId,
        branchId: examination.branchId,
        isActive: true,
        ...sharedScopeFilter,
      },
    },
    orderBy: [{ examDate: "asc" }, { startTime: "asc" }, { subjectCode: "asc" }],
    select: {
      id: true,
      subjectCode: true,
      subjectName: true,
      examDate: true,
      startTime: true,
      endTime: true,
      examination: {
        select: {
          id: true,
          code: true,
          name: true,
          examType: true,
          batchId: true,
          batch: { select: { code: true } },
        },
      },
    },
  });

  if (otherExamSubjects.length === 0) {
    return [];
  }

  const otherSlots = otherExamSubjects.map(toScheduledSlot);
  const otherById = new Map(otherExamSubjects.map((item) => [item.id, item]));
  const conflicts: CrossExamTimetableConflict[] = [];

  for (const candidate of subjectsToCheck) {
    const overlap = detectSubjectScheduleOverlaps({
      candidate: {
        examDateIso: candidate.examDateIso,
        startTime: candidate.startTime,
        endTime: candidate.endTime,
      },
      existingSubjects: otherSlots,
    });

    if (!overlap.hasOverlap) {
      continue;
    }

    for (const slot of overlap.conflictingSubjects) {
      const matched = otherById.get(slot.id);
      if (!matched) continue;
      conflicts.push({
        examinationId: matched.examination.id,
        examinationCode: matched.examination.code,
        examinationName: matched.examination.name,
        examType: matched.examination.examType,
        batchId: matched.examination.batchId,
        batchCode: matched.examination.batch?.code ?? null,
        subjectId: matched.id,
        subjectCode: matched.subjectCode,
        subjectName: matched.subjectName,
        examDate: slot.examDateIso,
        startTime: slot.startTime,
        endTime: slot.endTime,
        ...(candidate.id ? { candidateSubjectId: candidate.id } : {}),
        candidateSubjectCode: candidate.subjectCode,
      });
    }
  }

  return conflicts;
}

export async function authorizeExamReadAccess(
  ctx: AuthContext,
  examinationId: string
): Promise<
  | { status: "NOT_FOUND" }
  | { status: "FORBIDDEN" }
  | {
      status: "OK";
      isPortalOnlyView: boolean;
      examination: ExamSummaryForSubjects;
    }
> {
  const caps = resolveExaminationActorCapabilities(ctx);
  if (!caps.canView) {
    throw new AuthorizationError(
      "Forbidden: missing required permission 'examinations:view'.",
      403
    );
  }

  if (!isValidUuid(examinationId)) {
    return { status: "NOT_FOUND" };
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
      registrationDeadline: true,
      isActive: true,
      resultStatus: true,
    },
  });

  if (!examination || examination.instituteId !== ctx.instituteId) {
    return { status: "NOT_FOUND" };
  }

  if (caps.isPortalOnlyView) {
    if (!examination.isActive || examination.resultStatus !== "PUBLISHED") {
      return { status: "NOT_FOUND" };
    }

    const portalStudentIds = Array.from(
      new Set([
        ...(ctx.studentId ? [ctx.studentId] : []),
        ...ctx.wardStudentIds,
      ])
    );
    if (portalStudentIds.length === 0) {
      return { status: "FORBIDDEN" };
    }

    const reg = await prisma.examRegistration.findFirst({
      where: {
        examinationId: examination.id,
        instituteId: ctx.instituteId,
        studentId: { in: portalStudentIds },
        status: "REGISTERED",
      },
      select: { id: true },
    });
    if (!reg) {
      return { status: "FORBIDDEN" };
    }
  } else if (!canAccessBranch(ctx, examination.branchId)) {
    return { status: "FORBIDDEN" };
  }

  return {
    status: "OK",
    isPortalOnlyView: caps.isPortalOnlyView,
    examination: {
      id: examination.id,
      code: examination.code,
      name: examination.name,
      examType: examination.examType,
      branchId: examination.branchId,
      academicYearId: examination.academicYearId,
      courseId: examination.courseId,
      batchId: examination.batchId,
      startDate: toIsoDate(examination.startDate),
      endDate: toIsoDate(examination.endDate),
      registrationDeadline: examination.registrationDeadline
        ? toIsoDate(examination.registrationDeadline)
        : null,
      isActive: examination.isActive,
      resultStatus: examination.resultStatus,
    },
  };
}

export async function getExamSubjects(ctx: AuthContext, examinationId: string) {
  const access = await authorizeExamReadAccess(ctx, examinationId);
  if (access.status !== "OK") {
    return access;
  }

  const rows = await prisma.examSubject.findMany({
    where: {
      examinationId: access.examination.id,
      instituteId: ctx.instituteId,
    },
    orderBy: [{ displayOrder: "asc" }, { examDate: "asc" }, { startTime: "asc" }],
    select: {
      id: true,
      examinationId: true,
      subjectCode: true,
      subjectName: true,
      maxMarks: true,
      passingMarks: true,
      examDate: true,
      startTime: true,
      endTime: true,
      durationMinutes: true,
      instructions: true,
      displayOrder: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return {
    status: "OK" as const,
    examination: access.examination,
    subjects: rows.map(serializeExamSubject),
  };
}

export async function getExamTimetable(ctx: AuthContext, examinationId: string) {
  const access = await authorizeExamReadAccess(ctx, examinationId);
  if (access.status !== "OK") {
    return access;
  }

  const rows = await prisma.examSubject.findMany({
    where: {
      examinationId: access.examination.id,
      instituteId: ctx.instituteId,
    },
    orderBy: [{ examDate: "asc" }, { startTime: "asc" }, { displayOrder: "asc" }],
    select: {
      id: true,
      examinationId: true,
      subjectCode: true,
      subjectName: true,
      maxMarks: true,
      passingMarks: true,
      examDate: true,
      startTime: true,
      endTime: true,
      durationMinutes: true,
      instructions: true,
      displayOrder: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const subjects = rows.map(serializeExamSubject);

  const crossExamConflicts = access.isPortalOnlyView
    ? []
    : await findCrossExamTimetableConflicts(prisma, {
        examination: {
          id: access.examination.id,
          instituteId: ctx.instituteId,
          branchId: access.examination.branchId,
          courseId: access.examination.courseId,
          batchId: access.examination.batchId,
        },
        subjectsToCheck: subjects.map((s) => ({
          id: s.id,
          subjectCode: s.subjectCode,
          examDateIso: s.examDate,
          startTime: s.startTime,
          endTime: s.endTime,
        })),
      });

  return {
    status: "OK" as const,
    examination: access.examination,
    subjects,
    crossExamConflicts,
  };
}

export async function createExamSubject(
  ctx: AuthContext,
  input: ExamSubjectCreateInput
) {
  assertNonPortalExamManager(ctx);

  const parsed = examSubjectCreateSchema.safeParse(input);
  if (!parsed.success) {
    const firstError =
      parsed.error.issues[0]?.message ?? "Invalid subject input.";
    throw new DomainError(firstError);
  }
  const data = parsed.data;

  const durationCheck = validateSubjectDurationConsistency({
    startTime: data.startTime,
    endTime: data.endTime,
    durationMinutes: data.durationMinutes,
  });
  if (!durationCheck.valid) {
    throw new DomainError(
      durationCheck.reason ?? "Invalid subject schedule duration."
    );
  }

  let txResult: {
    subject: ExamSubjectDto;
    branchId: string;
    examinationCode: string;
    conflicts: CrossExamTimetableConflict[];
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

      const policyCheck = evaluateExamSubjectEditPolicy({
        resultStatus: lockedExam.result_status,
        operation: "CREATE",
      });
      if (!policyCheck.allowed) {
        throw new DomainError(
          policyCheck.reason ??
            "Subjects cannot be created in the examination's current workflow state."
        );
      }

      const dateWindowCheck = validateSubjectExamDateWindow({
        subjectExamDateIso: data.examDate,
        examinationStartDateIso: toIsoDate(lockedExam.start_date),
        examinationEndDateIso: toIsoDate(lockedExam.end_date),
      });
      if (!dateWindowCheck.valid) {
        throw new DomainError(
          dateWindowCheck.reason ??
            "Subject date falls outside the examination schedule window."
        );
      }

      const existingSubjects = await tx.examSubject.findMany({
        where: {
          examinationId: lockedExam.id,
          instituteId: ctx.instituteId,
        },
        select: {
          id: true,
          subjectCode: true,
          subjectName: true,
          examDate: true,
          startTime: true,
          endTime: true,
        },
      });

      const duplicateCode = existingSubjects.find(
        (s) => s.subjectCode.toUpperCase() === data.subjectCode
      );
      if (duplicateCode) {
        throw new DomainError(
          `Subject code '${data.subjectCode}' already exists in this examination.`
        );
      }

      const overlap = detectSubjectScheduleOverlaps({
        candidate: {
          examDateIso: data.examDate,
          startTime: data.startTime,
          endTime: data.endTime,
        },
        existingSubjects: existingSubjects.map(toScheduledSlot),
      });
      if (overlap.hasOverlap) {
        throw new DomainError(
          overlap.reason ??
            "Subject schedule overlaps with another subject in this examination."
        );
      }

      const created = await tx.examSubject.create({
        data: {
          examinationId: lockedExam.id,
          instituteId: ctx.instituteId,
          subjectCode: data.subjectCode,
          subjectName: data.subjectName,
          maxMarks: data.maxMarks,
          passingMarks: data.passingMarks,
          examDate: parseUtcDate(data.examDate),
          startTime: parseUtcTime(data.startTime),
          endTime: parseUtcTime(data.endTime),
          durationMinutes: data.durationMinutes,
          instructions: data.instructions ?? null,
          displayOrder: data.displayOrder,
        },
        select: {
          id: true,
          examinationId: true,
          subjectCode: true,
          subjectName: true,
          maxMarks: true,
          passingMarks: true,
          examDate: true,
          startTime: true,
          endTime: true,
          durationMinutes: true,
          instructions: true,
          displayOrder: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      const conflicts = await findCrossExamTimetableConflicts(tx, {
        examination: {
          id: lockedExam.id,
          instituteId: lockedExam.institute_id,
          branchId: lockedExam.branch_id,
          courseId: lockedExam.course_id,
          batchId: lockedExam.batch_id,
        },
        subjectsToCheck: [
          {
            id: created.id,
            subjectCode: created.subjectCode,
            examDateIso: data.examDate,
            startTime: data.startTime,
            endTime: data.endTime,
          },
        ],
      });

      return {
        subject: serializeExamSubject(created),
        branchId: lockedExam.branch_id,
        examinationCode: lockedExam.code,
        conflicts,
      };
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new DomainError(
        `Subject code '${data.subjectCode}' already exists in this examination.`
      );
    }
    throw err;
  }

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_SUBJECT_CREATED",
    entityType: "ExamSubject",
    entityId: txResult.subject.id,
    metadata: {
      examinationId: data.examinationId,
      examinationCode: txResult.examinationCode,
      subjectId: txResult.subject.id,
      subjectCode: txResult.subject.subjectCode,
      subjectName: txResult.subject.subjectName,
      maxMarks: txResult.subject.maxMarks,
      passingMarks: txResult.subject.passingMarks,
      examDate: txResult.subject.examDate,
      startTime: txResult.subject.startTime,
      endTime: txResult.subject.endTime,
      durationMinutes: txResult.subject.durationMinutes,
      displayOrder: txResult.subject.displayOrder,
      crossExamConflictCount: txResult.conflicts.length,
    },
  });

  return {
    subject: txResult.subject,
    conflicts: txResult.conflicts,
  };
}

export async function updateExamSubject(
  ctx: AuthContext,
  input: ExamSubjectUpdateInput
) {
  assertNonPortalExamManager(ctx);

  const parsed = examSubjectUpdateSchema.safeParse(input);
  if (!parsed.success) {
    const firstError =
      parsed.error.issues[0]?.message ?? "Invalid subject update input.";
    throw new DomainError(firstError);
  }
  const data = parsed.data;

  const durationCheck = validateSubjectDurationConsistency({
    startTime: data.startTime,
    endTime: data.endTime,
    durationMinutes: data.durationMinutes,
  });
  if (!durationCheck.valid) {
    throw new DomainError(
      durationCheck.reason ?? "Invalid subject schedule duration."
    );
  }

  let txResult: {
    subject: ExamSubjectDto;
    branchId: string;
    examinationCode: string;
    before: ExamSubjectDto;
    conflicts: CrossExamTimetableConflict[];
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

      const existingTarget = await tx.examSubject.findUnique({
        where: { id: data.subjectId },
        select: {
          id: true,
          examinationId: true,
          instituteId: true,
          subjectCode: true,
          subjectName: true,
          maxMarks: true,
          passingMarks: true,
          examDate: true,
          startTime: true,
          endTime: true,
          durationMinutes: true,
          instructions: true,
          displayOrder: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (
        !existingTarget ||
        existingTarget.instituteId !== ctx.instituteId ||
        existingTarget.examinationId !== lockedExam.id
      ) {
        throw new DomainError("Examination subject not found.");
      }

      const maxRecordedMarkAgg = await tx.examMark.aggregate({
        where: {
          examSubjectId: existingTarget.id,
          examinationId: lockedExam.id,
          instituteId: ctx.instituteId,
          marksObtained: { not: null },
        },
        _max: { marksObtained: true },
      });

      const highestRecordedMark =
        maxRecordedMarkAgg._max.marksObtained !== null &&
        maxRecordedMarkAgg._max.marksObtained !== undefined
          ? Number(maxRecordedMarkAgg._max.marksObtained)
          : null;

      const policyCheck = evaluateExamSubjectEditPolicy({
        resultStatus: lockedExam.result_status,
        operation: "UPDATE",
        highestRecordedMark,
        proposedMaxMarks: data.maxMarks,
      });
      if (!policyCheck.allowed) {
        throw new DomainError(
          policyCheck.reason ??
            "Subject cannot be updated in the examination's current workflow state."
        );
      }

      const dateWindowCheck = validateSubjectExamDateWindow({
        subjectExamDateIso: data.examDate,
        examinationStartDateIso: toIsoDate(lockedExam.start_date),
        examinationEndDateIso: toIsoDate(lockedExam.end_date),
      });
      if (!dateWindowCheck.valid) {
        throw new DomainError(
          dateWindowCheck.reason ??
            "Subject date falls outside the examination schedule window."
        );
      }

      const existingSubjects = await tx.examSubject.findMany({
        where: {
          examinationId: lockedExam.id,
          instituteId: ctx.instituteId,
        },
        select: {
          id: true,
          subjectCode: true,
          subjectName: true,
          examDate: true,
          startTime: true,
          endTime: true,
        },
      });

      const duplicateCode = existingSubjects.find(
        (s) =>
          s.id !== existingTarget.id &&
          s.subjectCode.toUpperCase() === data.subjectCode
      );
      if (duplicateCode) {
        throw new DomainError(
          `Subject code '${data.subjectCode}' already exists in this examination.`
        );
      }

      const overlap = detectSubjectScheduleOverlaps({
        candidate: {
          subjectId: existingTarget.id,
          examDateIso: data.examDate,
          startTime: data.startTime,
          endTime: data.endTime,
        },
        existingSubjects: existingSubjects.map(toScheduledSlot),
      });
      if (overlap.hasOverlap) {
        throw new DomainError(
          overlap.reason ??
            "Subject schedule overlaps with another subject in this examination."
        );
      }

      const updated = await tx.examSubject.update({
        where: { id: existingTarget.id },
        data: {
          subjectCode: data.subjectCode,
          subjectName: data.subjectName,
          maxMarks: data.maxMarks,
          passingMarks: data.passingMarks,
          examDate: parseUtcDate(data.examDate),
          startTime: parseUtcTime(data.startTime),
          endTime: parseUtcTime(data.endTime),
          durationMinutes: data.durationMinutes,
          instructions: data.instructions ?? null,
          displayOrder: data.displayOrder,
        },
        select: {
          id: true,
          examinationId: true,
          subjectCode: true,
          subjectName: true,
          maxMarks: true,
          passingMarks: true,
          examDate: true,
          startTime: true,
          endTime: true,
          durationMinutes: true,
          instructions: true,
          displayOrder: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      const conflicts = await findCrossExamTimetableConflicts(tx, {
        examination: {
          id: lockedExam.id,
          instituteId: lockedExam.institute_id,
          branchId: lockedExam.branch_id,
          courseId: lockedExam.course_id,
          batchId: lockedExam.batch_id,
        },
        subjectsToCheck: [
          {
            id: updated.id,
            subjectCode: updated.subjectCode,
            examDateIso: data.examDate,
            startTime: data.startTime,
            endTime: data.endTime,
          },
        ],
      });

      return {
        subject: serializeExamSubject(updated),
        before: serializeExamSubject(existingTarget),
        branchId: lockedExam.branch_id,
        examinationCode: lockedExam.code,
        conflicts,
      };
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new DomainError(
        `Subject code '${data.subjectCode}' already exists in this examination.`
      );
    }
    throw err;
  }

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_SUBJECT_UPDATED",
    entityType: "ExamSubject",
    entityId: txResult.subject.id,
    metadata: {
      examinationId: data.examinationId,
      examinationCode: txResult.examinationCode,
      subjectId: txResult.subject.id,
      before: {
        subjectCode: txResult.before.subjectCode,
        subjectName: txResult.before.subjectName,
        maxMarks: txResult.before.maxMarks,
        passingMarks: txResult.before.passingMarks,
        examDate: txResult.before.examDate,
        startTime: txResult.before.startTime,
        endTime: txResult.before.endTime,
        durationMinutes: txResult.before.durationMinutes,
        displayOrder: txResult.before.displayOrder,
      },
      after: {
        subjectCode: txResult.subject.subjectCode,
        subjectName: txResult.subject.subjectName,
        maxMarks: txResult.subject.maxMarks,
        passingMarks: txResult.subject.passingMarks,
        examDate: txResult.subject.examDate,
        startTime: txResult.subject.startTime,
        endTime: txResult.subject.endTime,
        durationMinutes: txResult.subject.durationMinutes,
        displayOrder: txResult.subject.displayOrder,
      },
      crossExamConflictCount: txResult.conflicts.length,
    },
  });

  return {
    subject: txResult.subject,
    conflicts: txResult.conflicts,
  };
}

export async function deleteExamSubject(
  ctx: AuthContext,
  examinationId: string,
  subjectId: string
) {
  assertNonPortalExamManager(ctx);

  if (!isValidUuid(examinationId)) {
    throw new DomainError("Invalid examination identifier.");
  }
  if (!isValidUuid(subjectId)) {
    throw new DomainError("Invalid subject identifier.");
  }

  const txResult = await prisma.$transaction(async (tx) => {
    const lockedExam = await lockExaminationInTx(
      tx,
      examinationId,
      ctx.instituteId
    );

    if (!canAccessBranch(ctx, lockedExam.branch_id)) {
      throw new AuthorizationError(
        "Forbidden: you do not have access to this examination's branch.",
        403
      );
    }

    const existingTarget = await tx.examSubject.findUnique({
      where: { id: subjectId },
      select: {
        id: true,
        examinationId: true,
        instituteId: true,
        subjectCode: true,
        subjectName: true,
        maxMarks: true,
        passingMarks: true,
        examDate: true,
        startTime: true,
        endTime: true,
        durationMinutes: true,
        instructions: true,
        displayOrder: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (
      !existingTarget ||
      existingTarget.instituteId !== ctx.instituteId ||
      existingTarget.examinationId !== lockedExam.id
    ) {
      throw new DomainError("Examination subject not found.");
    }

    const [existingMarkCount, existingCorrectionCount] = await Promise.all([
      tx.examMark.count({
        where: {
          examSubjectId: existingTarget.id,
          examinationId: lockedExam.id,
          instituteId: ctx.instituteId,
        },
      }),
      tx.examMarkCorrectionHistory.count({
        where: {
          examSubjectId: existingTarget.id,
          examinationId: lockedExam.id,
        },
      }),
    ]);

    const policyCheck = evaluateExamSubjectEditPolicy({
      resultStatus: lockedExam.result_status,
      operation: "DELETE",
      existingMarkCount,
      existingCorrectionCount,
    });
    if (!policyCheck.allowed) {
      throw new DomainError(
        policyCheck.reason ??
          "Subject cannot be deleted in the examination's current state."
      );
    }

    await tx.examSubject.delete({
      where: { id: existingTarget.id },
    });

    return {
      deleted: serializeExamSubject(existingTarget),
      branchId: lockedExam.branch_id,
      examinationCode: lockedExam.code,
    };
  });

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_SUBJECT_DELETED",
    entityType: "ExamSubject",
    entityId: txResult.deleted.id,
    metadata: {
      examinationId,
      examinationCode: txResult.examinationCode,
      subjectId: txResult.deleted.id,
      subjectCode: txResult.deleted.subjectCode,
      subjectName: txResult.deleted.subjectName,
      examDate: txResult.deleted.examDate,
      startTime: txResult.deleted.startTime,
      endTime: txResult.deleted.endTime,
    },
  });

  return txResult.deleted;
}

export async function reorderExamSubjects(
  ctx: AuthContext,
  input: ExamSubjectReorderInput
) {
  assertNonPortalExamManager(ctx);

  const parsed = examSubjectReorderSchema.safeParse(input);
  if (!parsed.success) {
    const firstError =
      parsed.error.issues[0]?.message ?? "Invalid subject reorder request.";
    throw new DomainError(firstError);
  }
  const { examinationId, orderedSubjectIds } = parsed.data;

  const txResult = await prisma.$transaction(async (tx) => {
    const lockedExam = await lockExaminationInTx(
      tx,
      examinationId,
      ctx.instituteId
    );

    if (!canAccessBranch(ctx, lockedExam.branch_id)) {
      throw new AuthorizationError(
        "Forbidden: you do not have access to this examination's branch.",
        403
      );
    }

    const policyCheck = evaluateExamSubjectEditPolicy({
      resultStatus: lockedExam.result_status,
      operation: "REORDER",
    });
    if (!policyCheck.allowed) {
      throw new DomainError(
        policyCheck.reason ??
          "Subjects cannot be reordered in the examination's current workflow state."
      );
    }

    const existingSubjects = await tx.examSubject.findMany({
      where: {
        examinationId: lockedExam.id,
        instituteId: ctx.instituteId,
      },
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        subjectCode: true,
        displayOrder: true,
      },
    });

    const reorderCheck = validateSubjectReorderIds({
      currentSubjectIds: existingSubjects.map((s) => s.id),
      orderedSubjectIds,
    });
    if (!reorderCheck.valid) {
      throw new DomainError(
        reorderCheck.reason ?? "Invalid subject ordering list."
      );
    }

    const updatedSubjects: ExamSubjectDto[] = [];
    for (let idx = 0; idx < orderedSubjectIds.length; idx++) {
      const targetId = orderedSubjectIds[idx];
      const updated = await tx.examSubject.update({
        where: { id: targetId },
        data: { displayOrder: idx + 1 },
        select: {
          id: true,
          examinationId: true,
          subjectCode: true,
          subjectName: true,
          maxMarks: true,
          passingMarks: true,
          examDate: true,
          startTime: true,
          endTime: true,
          durationMinutes: true,
          instructions: true,
          displayOrder: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      updatedSubjects.push(serializeExamSubject(updated));
    }

    return {
      subjects: updatedSubjects,
      branchId: lockedExam.branch_id,
      examinationCode: lockedExam.code,
      beforeOrder: existingSubjects.map((s) => ({
        id: s.id,
        subjectCode: s.subjectCode,
        displayOrder: s.displayOrder,
      })),
      afterOrder: updatedSubjects.map((s) => ({
        id: s.id,
        subjectCode: s.subjectCode,
        displayOrder: s.displayOrder,
      })),
    };
  });

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_SUBJECT_REORDERED",
    entityType: "ExamSubject",
    entityId: examinationId,
    metadata: {
      examinationId,
      examinationCode: txResult.examinationCode,
      beforeOrder: txResult.beforeOrder,
      afterOrder: txResult.afterOrder,
    },
  });

  return {
    examinationId,
    subjects: txResult.subjects,
  };
}
