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
import { isValidUuid, sanitizeUuidFilter } from "@/lib/validations/ids";
import { getTodayIsoInKolkata } from "@/lib/validations/stage4c";
import {
  examRegisterBulkSchema,
  examRegisterSingleSchema,
  examRegistrationCancelSchema,
  examRegistrationReactivateSchema,
  type ExamRegisterBulkInput,
  type ExamRegisterSingleInput,
  type ExamRegistrationCancelInput,
  type ExamRegistrationReactivateInput,
  type ExamRegistrationStatusValue,
} from "@/lib/validations/stage4d";
import {
  authorizeExamReadAccess,
  lockExaminationInTx,
  type LockedExaminationRow,
} from "./examination-phase4";
import {
  evaluateRegistrationCancellationPolicy,
  evaluateRegistrationDeadline,
  evaluateStudentExamRegistrationEligibility,
} from "./examination-scope";

export interface ExamRegistrationsFilters {
  search?: string;
  status?: string;
  batchId?: string;
  page?: number;
  pageSize?: number;
}

export interface ExamRegistrationDto {
  id: string;
  examinationId: string;
  branchId: string;
  studentId: string;
  status: ExamRegistrationStatusValue;
  registeredAt: string;
  registeredBy: { id: string; fullName: string } | null;
  cancelledReason: string | null;
  cancelledAt: string | null;
  cancelledBy: { id: string; fullName: string } | null;
  canCancel: boolean;
  student: {
    id: string;
    admissionNumber: string;
    rollNumber: string | null;
    academicStatus: string;
    fullName: string;
    batch: { id: string; code: string; name: string } | null;
  };
}

export interface EligibleExamStudentDto {
  studentId: string;
  admissionNumber: string;
  rollNumber: string | null;
  fullName: string;
  batch: { id: string; code: string; name: string } | null;
  registrationMode: "CREATE" | "REACTIVATE";
  existingRegistrationId: string | null;
}

export interface BulkRegistrationSummary {
  examinationId: string;
  examinationCode: string;
  requestedCount: number;
  eligibleCount: number;
  registeredCount: number;
  reactivatedCount: number;
  alreadyRegisteredCount: number;
  ineligibleCount: number;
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

function getPortalStudentIds(
  ctx: Pick<AuthContext, "studentId" | "wardStudentIds">
): string[] {
  return Array.from(
    new Set([...(ctx.studentId ? [ctx.studentId] : []), ...ctx.wardStudentIds])
  );
}

function parseRegistrationStatusFilter(
  value?: string
): ExamRegistrationStatusValue | undefined {
  const trimmed = value?.trim().toUpperCase();
  if (trimmed === "REGISTERED" || trimmed === "CANCELLED") {
    return trimmed;
  }
  return undefined;
}

export function assertNonPortalExamRegistrar(
  ctx: Pick<AuthContext, "roles" | "permissions">
) {
  if (!hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_REGISTER_STUDENTS)) {
    throw new AuthorizationError(
      "Forbidden: missing non-portal examination student-registration permission.",
      403
    );
  }
}

function assertNoLinkedMarksOrResultsForReactivation(reg: {
  _count?: { marks?: number; examResults?: number };
}) {
  const markCount = reg._count?.marks ?? 0;
  const resultCount = reg._count?.examResults ?? 0;
  if (markCount > 0 || resultCount > 0) {
    throw new DomainError(
      "Cannot reactivate a cancelled registration that already has recorded marks or calculated results."
    );
  }
}

function buildExamEligibilityInput(lockedExam: LockedExaminationRow) {
  return {
    instituteId: lockedExam.institute_id,
    branchId: lockedExam.branch_id,
    academicYearId: lockedExam.academic_year_id,
    courseId: lockedExam.course_id,
    batchId: lockedExam.batch_id,
    isActive: lockedExam.is_active,
    resultStatus: lockedExam.result_status,
    startDateIso: toIsoDate(lockedExam.start_date),
    endDateIso: toIsoDate(lockedExam.end_date),
    registrationDeadlineIso: lockedExam.registration_deadline
      ? toIsoDate(lockedExam.registration_deadline)
      : null,
  };
}

function serializeRegistrationRow(
  row: {
    id: string;
    examinationId: string;
    branchId: string;
    studentId: string;
    status: ExamRegistrationStatusValue;
    registeredAt: Date;
    cancelledReason: string | null;
    cancelledAt: Date | null;
    registeredBy?: { id: string; fullName: string } | null;
    cancelledBy?: { id: string; fullName: string } | null;
    _count?: { marks: number; examResults: number };
    student: {
      id: string;
      admissionNumber: string;
      rollNumber: string | null;
      academicStatus: string;
      user: { fullName: string };
      batch: { id: string; code: string; name: string } | null;
    };
  },
  options?: { isPortalOnlyView?: boolean }
): ExamRegistrationDto {
  const isPortal = Boolean(options?.isPortalOnlyView);
  const hasMarksOrResults =
    (row._count?.marks ?? 0) > 0 || (row._count?.examResults ?? 0) > 0;

  return {
    id: row.id,
    examinationId: row.examinationId,
    branchId: row.branchId,
    studentId: row.studentId,
    status: row.status,
    registeredAt: row.registeredAt.toISOString(),
    registeredBy: isPortal ? null : (row.registeredBy ?? null),
    cancelledReason: isPortal ? null : row.cancelledReason,
    cancelledAt: isPortal
      ? null
      : row.cancelledAt
        ? row.cancelledAt.toISOString()
        : null,
    cancelledBy: isPortal ? null : (row.cancelledBy ?? null),
    canCancel: !isPortal && row.status === "REGISTERED" && !hasMarksOrResults,
    student: {
      id: row.student.id,
      admissionNumber: row.student.admissionNumber,
      rollNumber: row.student.rollNumber,
      academicStatus: row.student.academicStatus,
      fullName: row.student.user.fullName,
      batch: row.student.batch,
    },
  };
}

export async function getExamRegistrations(
  ctx: AuthContext,
  examinationId: string,
  filters: ExamRegistrationsFilters = {}
) {
  const access = await authorizeExamReadAccess(ctx, examinationId);
  if (access.status !== "OK") {
    return access;
  }

  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 25));

  const baseWhere: Prisma.ExamRegistrationWhereInput = {
    examinationId: access.examination.id,
    instituteId: ctx.instituteId,
    branchId: access.examination.branchId,
  };

  if (access.isPortalOnlyView) {
    const portalStudentIds = getPortalStudentIds(ctx);
    if (portalStudentIds.length === 0) {
      return { status: "FORBIDDEN" as const };
    }
    baseWhere.studentId = { in: portalStudentIds };
    baseWhere.status = "REGISTERED";
  }

  const safeStatus = access.isPortalOnlyView
    ? undefined
    : parseRegistrationStatusFilter(filters.status);
  const safeBatchId = access.isPortalOnlyView
    ? undefined
    : sanitizeUuidFilter(filters.batchId);
  const q = filters.search?.trim();

  const studentFilter: Prisma.StudentWhereInput = {
    ...(safeBatchId ? { batchId: safeBatchId } : {}),
    ...(q
      ? {
          OR: [
            { admissionNumber: { contains: q, mode: "insensitive" } },
            { rollNumber: { contains: q, mode: "insensitive" } },
            { user: { fullName: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const listWhere: Prisma.ExamRegistrationWhereInput = {
    ...baseWhere,
    ...(safeStatus ? { status: safeStatus } : {}),
    ...(safeBatchId || q ? { student: studentFilter } : {}),
  };

  const [rows, totalCount, registeredCount, cancelledCount] = await Promise.all([
    prisma.examRegistration.findMany({
      where: listWhere,
      orderBy: [{ registeredAt: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        examinationId: true,
        branchId: true,
        studentId: true,
        status: true,
        registeredAt: true,
        cancelledReason: true,
        cancelledAt: true,
        registeredBy: { select: { id: true, fullName: true } },
        cancelledBy: { select: { id: true, fullName: true } },
        _count: { select: { marks: true, examResults: true } },
        student: {
          select: {
            id: true,
            admissionNumber: true,
            rollNumber: true,
            academicStatus: true,
            user: { select: { fullName: true } },
            batch: { select: { id: true, code: true, name: true } },
          },
        },
      },
    }),
    prisma.examRegistration.count({ where: listWhere }),
    prisma.examRegistration.count({
      where: { ...baseWhere, status: "REGISTERED" },
    }),
    access.isPortalOnlyView
      ? Promise.resolve(0)
      : prisma.examRegistration.count({
          where: { ...baseWhere, status: "CANCELLED" },
        }),
  ]);

  return {
    status: "OK" as const,
    examination: access.examination,
    isPortalOnlyView: access.isPortalOnlyView,
    items: rows.map((row) =>
      serializeRegistrationRow(row, { isPortalOnlyView: access.isPortalOnlyView })
    ),
    totalCount,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    summary: {
      registeredCount,
      cancelledCount,
    },
  };
}

export async function getEligibleExamStudents(
  ctx: AuthContext,
  examinationId: string,
  filters: { search?: string } = {}
) {
  assertNonPortalExamRegistrar(ctx);

  if (!isValidUuid(examinationId)) {
    return { status: "NOT_FOUND" as const };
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
    return { status: "NOT_FOUND" as const };
  }

  if (!canAccessBranch(ctx, examination.branchId)) {
    return { status: "FORBIDDEN" as const };
  }

  const examSummary = {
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
  };

  const todayIso = getTodayIsoInKolkata();
  const deadlineCheck = evaluateRegistrationDeadline({
    registrationDeadlineIso: examSummary.registrationDeadline,
    todayIso,
  });

  let closedReason: string | null = null;
  if (!examination.isActive) {
    closedReason = "Cannot register students for an inactive examination.";
  } else if (examination.resultStatus !== "DRAFT") {
    closedReason = `Student registrations can only be modified while examination workflow status is 'DRAFT' (current: '${examination.resultStatus}').`;
  } else if (!deadlineCheck.open) {
    closedReason = deadlineCheck.reason ?? "Registration deadline has passed.";
  }

  if (closedReason) {
    return {
      status: "OK" as const,
      examination: examSummary,
      registrationOpen: false,
      closedReason,
      students: [] as EligibleExamStudentDto[],
    };
  }

  const q = filters.search?.trim();

  const candidateStudents = await prisma.student.findMany({
    where: {
      instituteId: ctx.instituteId,
      deletedAt: null,
      academicStatus: "ACTIVE",
      enrollmentHistory: {
        some: {
          branchId: examination.branchId,
          academicYearId: examination.academicYearId,
          courseId: examination.courseId,
          ...(examination.batchId ? { batchId: examination.batchId } : {}),
          effectiveFrom: { lte: examination.endDate },
        },
      },
      ...(q
        ? {
            OR: [
              { admissionNumber: { contains: q, mode: "insensitive" } },
              { rollNumber: { contains: q, mode: "insensitive" } },
              { user: { fullName: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {}),
    },
    orderBy: [{ user: { fullName: "asc" } }, { admissionNumber: "asc" }],
    select: {
      id: true,
      instituteId: true,
      deletedAt: true,
      academicStatus: true,
      admissionNumber: true,
      rollNumber: true,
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
      examRegistrations: {
        where: {
          examinationId: examination.id,
          instituteId: ctx.instituteId,
        },
        select: { id: true, status: true },
        take: 1,
      },
    },
  });

  const eligibleStudents: EligibleExamStudentDto[] = [];

  for (const stu of candidateStudents) {
    const existingReg = stu.examRegistrations[0] ?? null;
    const verdict = evaluateStudentExamRegistrationEligibility({
      actorInstituteId: ctx.instituteId,
      actorCanAccessExamBranch: true,
      examination: {
        instituteId: examination.instituteId,
        branchId: examination.branchId,
        academicYearId: examination.academicYearId,
        courseId: examination.courseId,
        batchId: examination.batchId,
        isActive: examination.isActive,
        resultStatus: examination.resultStatus,
        startDateIso: examSummary.startDate,
        endDateIso: examSummary.endDate,
        registrationDeadlineIso: examSummary.registrationDeadline,
      },
      todayIso,
      student: {
        id: stu.id,
        instituteId: stu.instituteId,
        deletedAt: stu.deletedAt,
        academicStatus: stu.academicStatus,
      },
      enrollmentHistory: stu.enrollmentHistory,
      existingRegistration: existingReg,
    });

    if (verdict.eligible && verdict.mode) {
      eligibleStudents.push({
        studentId: stu.id,
        admissionNumber: stu.admissionNumber,
        rollNumber: stu.rollNumber,
        fullName: stu.user.fullName,
        batch: stu.batch,
        registrationMode: verdict.mode,
        existingRegistrationId:
          verdict.mode === "REACTIVATE" && existingReg ? existingReg.id : null,
      });
    }
  }

  return {
    status: "OK" as const,
    examination: examSummary,
    registrationOpen: true,
    closedReason: null,
    students: eligibleStudents,
  };
}

export async function registerExamStudent(
  ctx: AuthContext,
  input: ExamRegisterSingleInput
) {
  assertNonPortalExamRegistrar(ctx);

  const parsed = examRegisterSingleSchema.safeParse(input);
  if (!parsed.success) {
    const firstError =
      parsed.error.issues[0]?.message ?? "Invalid student registration request.";
    throw new DomainError(firstError);
  }
  const data = parsed.data;
  const todayIso = getTodayIsoInKolkata();

  let txResult: {
    mode: "CREATE" | "REACTIVATE";
    examinationCode: string;
    branchId: string;
    previousCancelledReason: string | null;
    registration: ExamRegistrationDto;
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

      const [student, existingReg] = await Promise.all([
        tx.student.findUnique({
          where: { id: data.studentId },
          select: {
            id: true,
            instituteId: true,
            deletedAt: true,
            academicStatus: true,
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
        }),
        tx.examRegistration.findUnique({
          where: {
            examinationId_studentId: {
              examinationId: lockedExam.id,
              studentId: data.studentId,
            },
          },
          select: {
            id: true,
            status: true,
            cancelledReason: true,
            _count: {
              select: {
                marks: true,
                examResults: true,
              },
            },
          },
        }),
      ]);

      if (!student || student.instituteId !== ctx.instituteId) {
        throw new DomainError("Student record not found in your institute.");
      }

      const eligibility = evaluateStudentExamRegistrationEligibility({
        actorInstituteId: ctx.instituteId,
        actorCanAccessExamBranch: true,
        examination: buildExamEligibilityInput(lockedExam),
        todayIso,
        student: {
          id: student.id,
          instituteId: student.instituteId,
          deletedAt: student.deletedAt,
          academicStatus: student.academicStatus,
        },
        enrollmentHistory: student.enrollmentHistory,
        existingRegistration: existingReg
          ? { id: existingReg.id, status: existingReg.status }
          : null,
      });

      if (!eligibility.eligible || !eligibility.mode) {
        throw new DomainError(
          eligibility.reason ?? "Student is not eligible for this examination."
        );
      }

      if (eligibility.mode === "REACTIVATE" && existingReg) {
        assertNoLinkedMarksOrResultsForReactivation(existingReg);
      }

      const now = new Date();
      const registrationSelect = {
        id: true,
        examinationId: true,
        branchId: true,
        studentId: true,
        status: true,
        registeredAt: true,
        cancelledReason: true,
        cancelledAt: true,
        registeredBy: { select: { id: true, fullName: true } },
        cancelledBy: { select: { id: true, fullName: true } },
        _count: { select: { marks: true, examResults: true } },
        student: {
          select: {
            id: true,
            admissionNumber: true,
            rollNumber: true,
            academicStatus: true,
            user: { select: { fullName: true } },
            batch: { select: { id: true, code: true, name: true } },
          },
        },
      } satisfies Prisma.ExamRegistrationSelect;

      const saved =
        eligibility.mode === "REACTIVATE" && existingReg
          ? await tx.examRegistration.update({
              where: { id: existingReg.id },
              data: {
                status: "REGISTERED",
                branchId: lockedExam.branch_id,
                registeredById: ctx.userId,
                registeredAt: now,
                cancelledReason: null,
                cancelledById: null,
                cancelledAt: null,
              },
              select: registrationSelect,
            })
          : await tx.examRegistration.create({
              data: {
                examinationId: lockedExam.id,
                instituteId: ctx.instituteId,
                branchId: lockedExam.branch_id,
                studentId: student.id,
                status: "REGISTERED",
                registeredById: ctx.userId,
                registeredAt: now,
              },
              select: registrationSelect,
            });

      return {
        mode: eligibility.mode,
        examinationCode: lockedExam.code,
        branchId: lockedExam.branch_id,
        previousCancelledReason: existingReg?.cancelledReason ?? null,
        registration: serializeRegistrationRow(saved),
      };
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new DomainError(
        "Student is already registered for this examination."
      );
    }
    throw err;
  }

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action:
      txResult.mode === "REACTIVATE"
        ? "EXAM_REGISTRATION_REACTIVATED"
        : "EXAM_STUDENT_REGISTERED",
    entityType: "ExamRegistration",
    entityId: txResult.registration.id,
    metadata: {
      examinationId: data.examinationId,
      examinationCode: txResult.examinationCode,
      registrationId: txResult.registration.id,
      studentId: data.studentId,
      admissionNumber: txResult.registration.student.admissionNumber,
      mode: txResult.mode,
      ...(txResult.previousCancelledReason
        ? { previousCancelledReason: txResult.previousCancelledReason }
        : {}),
    },
  });

  return {
    mode: txResult.mode,
    registration: txResult.registration,
  };
}

export async function bulkRegisterExamStudents(
  ctx: AuthContext,
  input: ExamRegisterBulkInput
): Promise<BulkRegistrationSummary> {
  assertNonPortalExamRegistrar(ctx);

  const parsed = examRegisterBulkSchema.safeParse(input);
  if (!parsed.success) {
    const firstError =
      parsed.error.issues[0]?.message ??
      "Invalid bulk student registration request.";
    throw new DomainError(firstError);
  }
  const data = parsed.data;
  const todayIso = getTodayIsoInKolkata();

  let summary: BulkRegistrationSummary & {
    branchId: string;
    createdStudentIds: string[];
    reactivatedRegistrationIds: string[];
  };

  try {
    summary = await prisma.$transaction(async (tx) => {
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

      const examInput = buildExamEligibilityInput(lockedExam);

      if (!examInput.isActive) {
        throw new DomainError(
          "Cannot register students for an inactive examination."
        );
      }
      if (examInput.resultStatus !== "DRAFT") {
        throw new DomainError(
          `Student registrations can only be modified while examination workflow status is 'DRAFT' (current: '${examInput.resultStatus}').`
        );
      }
      const deadlineCheck = evaluateRegistrationDeadline({
        registrationDeadlineIso: examInput.registrationDeadlineIso,
        todayIso,
      });
      if (!deadlineCheck.open) {
        throw new DomainError(
          deadlineCheck.reason ?? "Registration deadline has passed."
        );
      }

      const [students, existingRegs] = await Promise.all([
        tx.student.findMany({
          where: {
            instituteId: ctx.instituteId,
            id: { in: data.studentIds },
          },
          select: {
            id: true,
            instituteId: true,
            deletedAt: true,
            academicStatus: true,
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
        }),
        tx.examRegistration.findMany({
          where: {
            examinationId: lockedExam.id,
            instituteId: ctx.instituteId,
            studentId: { in: data.studentIds },
          },
          select: {
            id: true,
            studentId: true,
            status: true,
            _count: {
              select: {
                marks: true,
                examResults: true,
              },
            },
          },
        }),
      ]);

      const studentById = new Map(students.map((s) => [s.id, s]));
      const regByStudentId = new Map(existingRegs.map((r) => [r.studentId, r]));

      const toCreateStudentIds: string[] = [];
      const toReactivateRegIds: string[] = [];
      const alreadyRegisteredStudentIds: string[] = [];
      const ineligible: Array<{ studentId: string; reason: string }> = [];

      for (const studentId of data.studentIds) {
        const student = studentById.get(studentId);
        if (!student || student.instituteId !== ctx.instituteId) {
          ineligible.push({
            studentId,
            reason: "Student record not found in your institute.",
          });
          continue;
        }

        const existingReg = regByStudentId.get(studentId) ?? null;
        if (existingReg?.status === "REGISTERED") {
          alreadyRegisteredStudentIds.push(studentId);
          continue;
        }

        const verdict = evaluateStudentExamRegistrationEligibility({
          actorInstituteId: ctx.instituteId,
          actorCanAccessExamBranch: true,
          examination: examInput,
          todayIso,
          student: {
            id: student.id,
            instituteId: student.instituteId,
            deletedAt: student.deletedAt,
            academicStatus: student.academicStatus,
          },
          enrollmentHistory: student.enrollmentHistory,
          existingRegistration: existingReg
            ? { id: existingReg.id, status: existingReg.status }
            : null,
        });

        if (!verdict.eligible || !verdict.mode) {
          ineligible.push({
            studentId,
            reason:
              verdict.reason ?? "Student is not eligible for this examination.",
          });
          continue;
        }

        if (verdict.mode === "REACTIVATE" && existingReg) {
          const markCount = existingReg._count?.marks ?? 0;
          const resultCount = existingReg._count?.examResults ?? 0;
          if (markCount > 0 || resultCount > 0) {
            ineligible.push({
              studentId,
              reason:
                "Cannot reactivate a cancelled registration that already has recorded marks or calculated results.",
            });
            continue;
          }
          toReactivateRegIds.push(existingReg.id);
        } else {
          toCreateStudentIds.push(studentId);
        }
      }

      if (ineligible.length > 0) {
        throw new DomainError(
          `Bulk registration aborted: ${ineligible.length} student(s) are ineligible. ${ineligible[0].reason}`
        );
      }

      const eligibleCount = toCreateStudentIds.length + toReactivateRegIds.length;
      if (eligibleCount === 0) {
        throw new DomainError(
          "All selected students are already registered for this examination."
        );
      }

      const now = new Date();

      if (toCreateStudentIds.length > 0) {
        await tx.examRegistration.createMany({
          data: toCreateStudentIds.map((studentId) => ({
            examinationId: lockedExam.id,
            instituteId: ctx.instituteId,
            branchId: lockedExam.branch_id,
            studentId,
            status: "REGISTERED" as const,
            registeredById: ctx.userId,
            registeredAt: now,
          })),
        });
      }

      if (toReactivateRegIds.length > 0) {
        const reactivateResult = await tx.examRegistration.updateMany({
          where: {
            examinationId: lockedExam.id,
            instituteId: ctx.instituteId,
            id: { in: toReactivateRegIds },
            status: "CANCELLED",
          },
          data: {
            status: "REGISTERED",
            branchId: lockedExam.branch_id,
            registeredById: ctx.userId,
            registeredAt: now,
            cancelledReason: null,
            cancelledById: null,
            cancelledAt: null,
          },
        });
        if (reactivateResult.count !== toReactivateRegIds.length) {
          throw new DomainError(
            "Bulk registration aborted: one or more cancelled registrations could not be reactivated."
          );
        }
      }

      return {
        examinationId: lockedExam.id,
        examinationCode: lockedExam.code,
        branchId: lockedExam.branch_id,
        requestedCount: data.studentIds.length,
        eligibleCount,
        registeredCount: toCreateStudentIds.length,
        reactivatedCount: toReactivateRegIds.length,
        alreadyRegisteredCount: alreadyRegisteredStudentIds.length,
        ineligibleCount: 0,
        createdStudentIds: toCreateStudentIds,
        reactivatedRegistrationIds: toReactivateRegIds,
      };
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new DomainError(
        "One or more selected students are already registered for this examination."
      );
    }
    throw err;
  }

  await recordAuditLog({
    ctx,
    branchId: summary.branchId,
    action: "EXAM_STUDENTS_BULK_REGISTERED",
    entityType: "ExamRegistration",
    entityId: summary.examinationId,
    metadata: {
      examinationId: summary.examinationId,
      examinationCode: summary.examinationCode,
      requestedCount: summary.requestedCount,
      eligibleCount: summary.eligibleCount,
      registeredCount: summary.registeredCount,
      reactivatedCount: summary.reactivatedCount,
      alreadyRegisteredCount: summary.alreadyRegisteredCount,
      createdStudentIds: summary.createdStudentIds,
      reactivatedRegistrationIds: summary.reactivatedRegistrationIds,
    },
  });

  return {
    examinationId: summary.examinationId,
    examinationCode: summary.examinationCode,
    requestedCount: summary.requestedCount,
    eligibleCount: summary.eligibleCount,
    registeredCount: summary.registeredCount,
    reactivatedCount: summary.reactivatedCount,
    alreadyRegisteredCount: summary.alreadyRegisteredCount,
    ineligibleCount: summary.ineligibleCount,
  };
}

export async function cancelExamRegistration(
  ctx: AuthContext,
  input: ExamRegistrationCancelInput
) {
  assertNonPortalExamRegistrar(ctx);

  const parsed = examRegistrationCancelSchema.safeParse(input);
  if (!parsed.success) {
    const firstError =
      parsed.error.issues[0]?.message ??
      "Invalid registration cancellation request.";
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

    const existing = await tx.examRegistration.findUnique({
      where: { id: data.registrationId },
      select: {
        id: true,
        examinationId: true,
        instituteId: true,
        studentId: true,
        status: true,
        _count: {
          select: {
            marks: true,
            examResults: true,
          },
        },
      },
    });

    if (
      !existing ||
      existing.instituteId !== ctx.instituteId ||
      existing.examinationId !== lockedExam.id
    ) {
      throw new DomainError("Examination registration record not found.");
    }

    const cancelPolicy = evaluateRegistrationCancellationPolicy({
      examResultStatus: lockedExam.result_status,
      existingRegistrationStatus: existing.status,
      hasMarks: existing._count.marks > 0,
      hasStudentResults: existing._count.examResults > 0,
    });
    if (!cancelPolicy.allowed) {
      throw new DomainError(
        cancelPolicy.reason ?? "This registration cannot be cancelled."
      );
    }

    const updated = await tx.examRegistration.update({
      where: { id: existing.id },
      data: {
        status: "CANCELLED",
        cancelledReason: data.reason,
        cancelledById: ctx.userId,
        cancelledAt: new Date(),
      },
      select: {
        id: true,
        examinationId: true,
        branchId: true,
        studentId: true,
        status: true,
        registeredAt: true,
        cancelledReason: true,
        cancelledAt: true,
        registeredBy: { select: { id: true, fullName: true } },
        cancelledBy: { select: { id: true, fullName: true } },
        _count: { select: { marks: true, examResults: true } },
        student: {
          select: {
            id: true,
            admissionNumber: true,
            rollNumber: true,
            academicStatus: true,
            user: { select: { fullName: true } },
            batch: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });

    return {
      examinationCode: lockedExam.code,
      branchId: lockedExam.branch_id,
      registration: serializeRegistrationRow(updated),
    };
  });

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_REGISTRATION_CANCELLED",
    entityType: "ExamRegistration",
    entityId: txResult.registration.id,
    metadata: {
      examinationId: data.examinationId,
      examinationCode: txResult.examinationCode,
      registrationId: txResult.registration.id,
      studentId: txResult.registration.studentId,
      admissionNumber: txResult.registration.student.admissionNumber,
      reason: data.reason,
    },
  });

  return txResult.registration;
}

export async function reactivateExamRegistration(
  ctx: AuthContext,
  input: ExamRegistrationReactivateInput
) {
  assertNonPortalExamRegistrar(ctx);

  const parsed = examRegistrationReactivateSchema.safeParse(input);
  if (!parsed.success) {
    const firstError =
      parsed.error.issues[0]?.message ??
      "Invalid registration reactivation request.";
    throw new DomainError(firstError);
  }
  const data = parsed.data;
  const todayIso = getTodayIsoInKolkata();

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

    const existing = await tx.examRegistration.findUnique({
      where: { id: data.registrationId },
      select: {
        id: true,
        examinationId: true,
        instituteId: true,
        studentId: true,
        status: true,
        cancelledReason: true,
        _count: {
          select: {
            marks: true,
            examResults: true,
          },
        },
      },
    });

    if (
      !existing ||
      existing.instituteId !== ctx.instituteId ||
      existing.examinationId !== lockedExam.id
    ) {
      throw new DomainError("Examination registration record not found.");
    }

    const student = await tx.student.findUnique({
      where: { id: existing.studentId },
      select: {
        id: true,
        instituteId: true,
        deletedAt: true,
        academicStatus: true,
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
    });

    if (!student || student.instituteId !== ctx.instituteId) {
      throw new DomainError("Student record not found in your institute.");
    }

    const eligibility = evaluateStudentExamRegistrationEligibility({
      actorInstituteId: ctx.instituteId,
      actorCanAccessExamBranch: true,
      examination: buildExamEligibilityInput(lockedExam),
      todayIso,
      student: {
        id: student.id,
        instituteId: student.instituteId,
        deletedAt: student.deletedAt,
        academicStatus: student.academicStatus,
      },
      enrollmentHistory: student.enrollmentHistory,
      existingRegistration: { id: existing.id, status: existing.status },
    });

    if (!eligibility.eligible || eligibility.mode !== "REACTIVATE") {
      throw new DomainError(
        eligibility.reason ?? "This registration cannot be reactivated."
      );
    }

    assertNoLinkedMarksOrResultsForReactivation(existing);

    const updated = await tx.examRegistration.update({
      where: { id: existing.id },
      data: {
        status: "REGISTERED",
        branchId: lockedExam.branch_id,
        registeredById: ctx.userId,
        registeredAt: new Date(),
        cancelledReason: null,
        cancelledById: null,
        cancelledAt: null,
      },
      select: {
        id: true,
        examinationId: true,
        branchId: true,
        studentId: true,
        status: true,
        registeredAt: true,
        cancelledReason: true,
        cancelledAt: true,
        registeredBy: { select: { id: true, fullName: true } },
        cancelledBy: { select: { id: true, fullName: true } },
        _count: { select: { marks: true, examResults: true } },
        student: {
          select: {
            id: true,
            admissionNumber: true,
            rollNumber: true,
            academicStatus: true,
            user: { select: { fullName: true } },
            batch: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });

    return {
      examinationCode: lockedExam.code,
      branchId: lockedExam.branch_id,
      previousCancelledReason: existing.cancelledReason,
      registration: serializeRegistrationRow(updated),
    };
  });

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_REGISTRATION_REACTIVATED",
    entityType: "ExamRegistration",
    entityId: txResult.registration.id,
    metadata: {
      examinationId: data.examinationId,
      examinationCode: txResult.examinationCode,
      registrationId: txResult.registration.id,
      studentId: txResult.registration.studentId,
      admissionNumber: txResult.registration.student.admissionNumber,
      previousCancelledReason: txResult.previousCancelledReason,
    },
  });

  return txResult.registration;
}
