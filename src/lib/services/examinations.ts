import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError } from "@/lib/auth/session";
import {
  canAccessBranch,
  hasNonPortalPermission,
  type AuthContext,
} from "@/lib/auth/scope";
import { recordAuditLog } from "@/lib/audit/logger";
import { DomainError } from "@/lib/db/status";
import { isValidUuid } from "@/lib/validations/ids";
import { getTodayIsoInKolkata } from "@/lib/validations/stage4c";
import type {
  ExaminationCreateInput,
  ExaminationUpdateInput,
} from "@/lib/validations/stage4d";
import {
  buildExaminationWhereClause,
  evaluateExaminationEditPolicy,
  isHierarchyLockedAfterActivity,
  resolveExaminationActorCapabilities,
  type ExaminationDirectoryFilters,
} from "./examination-scope";

function parseUtcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function isUniqueViolation(err: unknown): boolean {
  return (
    Boolean(err) &&
    typeof err === "object" &&
    (err as { code?: unknown }).code === "P2002"
  );
}

export function assertNonPortalExamManager(
  ctx: Pick<AuthContext, "roles" | "permissions">
) {
  if (!hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_MANAGE)) {
    throw new AuthorizationError(
      "Forbidden: missing non-portal examination management permission.",
      403
    );
  }
}

async function validateExaminationHierarchyInTx(
  tx: Prisma.TransactionClient,
  ctx: Pick<AuthContext, "instituteId" | "isGlobalScope" | "allowedBranchIds" | "roles">,
  input: {
    branchId: string;
    academicYearId: string;
    courseId: string;
    batchId?: string;
  },
  existingUnchanged?: {
    branchId?: string;
    academicYearId?: string;
    courseId?: string;
    batchId?: string | null;
  }
) {
  if (!canAccessBranch(ctx, input.branchId)) {
    throw new AuthorizationError(
      "Forbidden: you do not have access to the selected branch.",
      403
    );
  }

  const [branch, academicYear, course, batch] = await Promise.all([
    tx.branch.findUnique({
      where: { id: input.branchId },
      select: { id: true, instituteId: true, isActive: true },
    }),
    tx.academicYear.findUnique({
      where: { id: input.academicYearId },
      select: { id: true, instituteId: true, isActive: true },
    }),
    tx.course.findUnique({
      where: { id: input.courseId },
      select: { id: true, instituteId: true, isActive: true },
    }),
    input.batchId
      ? tx.batch.findUnique({
          where: { id: input.batchId },
          select: {
            id: true,
            instituteId: true,
            branchId: true,
            academicYearId: true,
            courseId: true,
            isActive: true,
          },
        })
      : Promise.resolve(null),
  ]);

  if (!branch || branch.instituteId !== ctx.instituteId) {
    throw new DomainError("Selected branch was not found in your institute.");
  }
  if (!branch.isActive && existingUnchanged?.branchId !== branch.id) {
    throw new DomainError("Selected branch is inactive or archived.");
  }

  if (!academicYear || academicYear.instituteId !== ctx.instituteId) {
    throw new DomainError(
      "Selected academic year was not found in your institute."
    );
  }
  if (
    !academicYear.isActive &&
    existingUnchanged?.academicYearId !== academicYear.id
  ) {
    throw new DomainError("Selected academic year is inactive or archived.");
  }

  if (!course || course.instituteId !== ctx.instituteId) {
    throw new DomainError("Selected course was not found in your institute.");
  }
  if (!course.isActive && existingUnchanged?.courseId !== course.id) {
    throw new DomainError("Selected course is inactive or archived.");
  }

  if (input.batchId) {
    if (!batch || batch.instituteId !== ctx.instituteId) {
      throw new DomainError("Selected batch was not found in your institute.");
    }
    if (
      batch.branchId !== input.branchId ||
      batch.academicYearId !== input.academicYearId ||
      batch.courseId !== input.courseId
    ) {
      throw new DomainError(
        "Selected batch does not belong to the chosen branch, academic year, and course."
      );
    }
    if (!batch.isActive && existingUnchanged?.batchId !== batch.id) {
      throw new DomainError("Selected batch is inactive or archived.");
    }
  }
}

export async function getExaminationDashboardSummary(
  ctx: AuthContext,
  branchId?: string
) {
  const caps = resolveExaminationActorCapabilities(ctx);
  if (!caps.canView) {
    throw new AuthorizationError(
      "Forbidden: missing required permission 'examinations:view'.",
      403
    );
  }

  const baseWhere = buildExaminationWhereClause(ctx, { branchId });
  const todayDate = parseUtcDate(getTodayIsoInKolkata());

  const [
    totalExaminations,
    activeExaminations,
    draftExaminations,
    upcomingExaminations,
    recentExaminations,
  ] = await Promise.all([
    prisma.examination.count({ where: baseWhere }),
    prisma.examination.count({ where: { ...baseWhere, isActive: true } }),
    caps.isPortalOnlyView
      ? Promise.resolve(0)
      : prisma.examination.count({
          where: { ...baseWhere, resultStatus: "DRAFT" },
        }),
    prisma.examination.count({
      where: {
        ...baseWhere,
        isActive: true,
        startDate: { gte: todayDate },
      },
    }),
    prisma.examination.findMany({
      where: baseWhere,
      orderBy: [{ startDate: "asc" }, { createdAt: "desc" }],
      take: 5,
      select: {
        id: true,
        code: true,
        name: true,
        examType: true,
        startDate: true,
        endDate: true,
        isActive: true,
        resultStatus: true,
        branch: { select: { id: true, code: true, name: true } },
        academicYear: { select: { id: true, code: true } },
        course: { select: { id: true, code: true, title: true } },
        batch: { select: { id: true, code: true, name: true } },
        _count: {
          select: {
            subjects: true,
            registrations: { where: { status: "REGISTERED" } },
          },
        },
      },
    }),
  ]);

  return {
    totalExaminations,
    activeExaminations,
    draftExaminations,
    upcomingExaminations,
    recentExaminations,
  };
}

export async function queryExaminationDirectory(
  ctx: AuthContext,
  filters: ExaminationDirectoryFilters
) {
  const caps = resolveExaminationActorCapabilities(ctx);
  if (!caps.canView) {
    throw new AuthorizationError(
      "Forbidden: missing required permission 'examinations:view'.",
      403
    );
  }

  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 20));
  const where = buildExaminationWhereClause(ctx, filters);

  const sortOrder = filters.sortOrder === "asc" ? "asc" : "desc";
  let orderBy: Prisma.ExaminationOrderByWithRelationInput[] = [
    { startDate: sortOrder },
    { createdAt: "desc" },
  ];
  if (filters.sortBy === "createdAt") {
    orderBy = [{ createdAt: sortOrder }];
  } else if (filters.sortBy === "code") {
    orderBy = [{ code: sortOrder }];
  } else if (filters.sortBy === "name") {
    orderBy = [{ name: sortOrder }];
  }

  const [items, totalCount] = await Promise.all([
    prisma.examination.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        code: true,
        name: true,
        examType: true,
        description: true,
        startDate: true,
        endDate: true,
        registrationDeadline: true,
        isActive: true,
        resultStatus: true,
        createdAt: true,
        branch: { select: { id: true, code: true, name: true } },
        academicYear: { select: { id: true, code: true, name: true } },
        course: { select: { id: true, code: true, title: true } },
        batch: { select: { id: true, code: true, name: true } },
        _count: {
          select: {
            subjects: true,
            registrations: { where: { status: "REGISTERED" } },
          },
        },
      },
    }),
    prisma.examination.count({ where }),
  ]);

  return {
    items,
    totalCount,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
  };
}

export async function getExaminationFormOptions(
  ctx: AuthContext,
  includeExisting?: {
    branchId?: string;
    academicYearId?: string;
    courseId?: string;
    batchId?: string | null;
  }
) {
  const branchWhere: Prisma.BranchWhereInput = ctx.isGlobalScope
    ? {
        instituteId: ctx.instituteId,
        OR: [
          { isActive: true },
          ...(includeExisting?.branchId ? [{ id: includeExisting.branchId }] : []),
        ],
      }
    : {
        instituteId: ctx.instituteId,
        id: { in: ctx.allowedBranchIds },
        OR: [
          { isActive: true },
          ...(includeExisting?.branchId ? [{ id: includeExisting.branchId }] : []),
        ],
      };

  const batchBranchConstraint: Prisma.BatchWhereInput = ctx.isGlobalScope
    ? {}
    : { branchId: { in: ctx.allowedBranchIds } };

  const [branches, academicYears, courses, batches] = await Promise.all([
    prisma.branch.findMany({
      where: branchWhere,
      select: { id: true, code: true, name: true, isActive: true },
      orderBy: [{ isHeadquarters: "desc" }, { name: "asc" }],
    }),
    prisma.academicYear.findMany({
      where: {
        instituteId: ctx.instituteId,
        OR: [
          { isActive: true },
          ...(includeExisting?.academicYearId
            ? [{ id: includeExisting.academicYearId }]
            : []),
        ],
      },
      select: {
        id: true,
        code: true,
        name: true,
        startDate: true,
        endDate: true,
        isCurrent: true,
        isActive: true,
      },
      orderBy: { startDate: "desc" },
    }),
    prisma.course.findMany({
      where: {
        instituteId: ctx.instituteId,
        OR: [
          { isActive: true },
          ...(includeExisting?.courseId ? [{ id: includeExisting.courseId }] : []),
        ],
      },
      select: { id: true, code: true, title: true, vertical: true, isActive: true },
      orderBy: { title: "asc" },
    }),
    prisma.batch.findMany({
      where: {
        instituteId: ctx.instituteId,
        ...batchBranchConstraint,
        OR: [
          { isActive: true },
          ...(includeExisting?.batchId ? [{ id: includeExisting.batchId }] : []),
        ],
      },
      select: {
        id: true,
        code: true,
        name: true,
        branchId: true,
        academicYearId: true,
        courseId: true,
        isActive: true,
      },
      orderBy: { name: "asc" },
    }),
  ]);

  return { branches, academicYears, courses, batches };
}

export async function getAuthorizedExaminationDetail(
  ctx: AuthContext,
  examinationId: string
) {
  const caps = resolveExaminationActorCapabilities(ctx);
  if (!caps.canView) {
    return { status: "FORBIDDEN" as const };
  }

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
      description: true,
      startDate: true,
      endDate: true,
      registrationDeadline: true,
      isActive: true,
      resultStatus: true,
      submittedAt: true,
      reviewedAt: true,
      approvedAt: true,
      publishedAt: true,
      lastDecisionReason: true,
      createdAt: true,
      updatedAt: true,
      branch: { select: { id: true, code: true, name: true, city: true, isActive: true } },
      academicYear: {
        select: {
          id: true,
          code: true,
          name: true,
          startDate: true,
          endDate: true,
          isCurrent: true,
          isActive: true,
        },
      },
      course: {
        select: {
          id: true,
          code: true,
          title: true,
          vertical: true,
          isActive: true,
        },
      },
      batch: {
        select: {
          id: true,
          code: true,
          name: true,
          shift: true,
          isActive: true,
        },
      },
      createdBy: { select: { id: true, fullName: true, email: true } },
      submittedBy: { select: { id: true, fullName: true, email: true } },
      reviewedBy: { select: { id: true, fullName: true, email: true } },
      approvedBy: { select: { id: true, fullName: true, email: true } },
      publishedBy: { select: { id: true, fullName: true, email: true } },
      _count: {
        select: {
          subjects: true,
          registrations: { where: { status: "REGISTERED" } },
          marks: true,
          studentResults: true,
        },
      },
    },
  });

  if (!examination || examination.instituteId !== ctx.instituteId) {
    return { status: "NOT_FOUND" as const };
  }

  if (caps.isPortalOnlyView) {
    if (!examination.isActive || examination.resultStatus !== "PUBLISHED") {
      return { status: "NOT_FOUND" as const };
    }
    const portalStudentIds = Array.from(
      new Set([
        ...(ctx.studentId ? [ctx.studentId] : []),
        ...ctx.wardStudentIds,
      ])
    );
    if (portalStudentIds.length === 0) {
      return { status: "FORBIDDEN" as const };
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
      return { status: "FORBIDDEN" as const };
    }
  } else if (!canAccessBranch(ctx, examination.branchId)) {
    return { status: "FORBIDDEN" as const };
  }

  const canAudit =
    !caps.isPortalOnlyView && hasNonPortalPermission(ctx, PERMISSIONS.AUDIT_VIEW);

  const auditLogs = canAudit
    ? await prisma.auditLog.findMany({
        where: {
          instituteId: ctx.instituteId,
          entityType: "Examination",
          entityId: examination.id,
        },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: {
          id: true,
          action: true,
          actorEmail: true,
          actorRole: true,
          createdAt: true,
        },
      })
    : [];

  const hierarchyLocked = isHierarchyLockedAfterActivity({
    resultStatus: examination.resultStatus,
    subjectCount: examination._count.subjects,
    registrationCount: examination._count.registrations,
  });

  return {
    status: "OK" as const,
    examination,
    auditLogs,
    hierarchyLocked,
    isPortalOnlyView: caps.isPortalOnlyView,
  };
}

export async function createExaminationRecord(
  ctx: AuthContext,
  input: ExaminationCreateInput
) {
  assertNonPortalExamManager(ctx);

  let created;
  try {
    created = await prisma.$transaction(async (tx) => {
      await validateExaminationHierarchyInTx(tx, ctx, {
        branchId: input.branchId,
        academicYearId: input.academicYearId,
        courseId: input.courseId,
        batchId: input.batchId,
      });

      const duplicate = await tx.examination.findFirst({
        where: { instituteId: ctx.instituteId, code: input.code },
        select: { id: true },
      });
      if (duplicate) {
        throw new DomainError(
          `An examination with code '${input.code}' already exists in this institute.`
        );
      }

      return tx.examination.create({
        data: {
          instituteId: ctx.instituteId,
          branchId: input.branchId,
          academicYearId: input.academicYearId,
          courseId: input.courseId,
          batchId: input.batchId ?? null,
          code: input.code,
          name: input.name,
          examType: input.examType,
          description: input.description ?? null,
          startDate: parseUtcDate(input.startDate),
          endDate: parseUtcDate(input.endDate),
          registrationDeadline: input.registrationDeadline
            ? parseUtcDate(input.registrationDeadline)
            : null,
          isActive: input.isActive,
          resultStatus: "DRAFT",
          createdById: ctx.userId,
        },
        select: {
          id: true,
          code: true,
          name: true,
          examType: true,
          branchId: true,
          academicYearId: true,
          courseId: true,
          batchId: true,
          isActive: true,
          resultStatus: true,
        },
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new DomainError(
        `An examination with code '${input.code}' already exists in this institute.`
      );
    }
    throw err;
  }

  await recordAuditLog({
    ctx,
    branchId: created.branchId,
    action: "EXAMINATION_CREATED",
    entityType: "Examination",
    entityId: created.id,
    metadata: {
      code: created.code,
      name: created.name,
      examType: created.examType,
      courseId: created.courseId,
      batchId: created.batchId,
      isActive: created.isActive,
    },
  });

  return created;
}

export async function updateExaminationRecord(
  ctx: AuthContext,
  input: ExaminationUpdateInput
) {
  assertNonPortalExamManager(ctx);

  let updated;
  try {
    updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.examination.findUnique({
        where: { id: input.examinationId },
        select: {
          id: true,
          instituteId: true,
          branchId: true,
          academicYearId: true,
          courseId: true,
          batchId: true,
          code: true,
          examType: true,
          startDate: true,
          endDate: true,
          isActive: true,
          resultStatus: true,
          _count: {
            select: {
              subjects: true,
              registrations: { where: { status: "REGISTERED" } },
            },
          },
        },
      });

      if (!existing || existing.instituteId !== ctx.instituteId) {
        throw new DomainError("Examination record not found.");
      }

      if (!canAccessBranch(ctx, existing.branchId)) {
        throw new AuthorizationError(
          "Forbidden: you do not have access to this examination's branch.",
          403
        );
      }

      const policyCheck = evaluateExaminationEditPolicy({
        resultStatus: existing.resultStatus,
        subjectCount: existing._count.subjects,
        registrationCount: existing._count.registrations,
        current: {
          code: existing.code,
          examType: existing.examType,
          branchId: existing.branchId,
          academicYearId: existing.academicYearId,
          courseId: existing.courseId,
          batchId: existing.batchId,
          startDateIso: existing.startDate.toISOString().slice(0, 10),
          endDateIso: existing.endDate.toISOString().slice(0, 10),
        },
        next: {
          code: input.code,
          examType: input.examType,
          branchId: input.branchId,
          academicYearId: input.academicYearId,
          courseId: input.courseId,
          batchId: input.batchId,
          startDateIso: input.startDate,
          endDateIso: input.endDate,
        },
      });

      if (!policyCheck.allowed) {
        throw new DomainError(
          policyCheck.reason ?? "Examination cannot be edited in its current state."
        );
      }

      await validateExaminationHierarchyInTx(
        tx,
        ctx,
        {
          branchId: input.branchId,
          academicYearId: input.academicYearId,
          courseId: input.courseId,
          batchId: input.batchId,
        },
        {
          branchId: existing.branchId,
          academicYearId: existing.academicYearId,
          courseId: existing.courseId,
          batchId: existing.batchId,
        }
      );

      if (existing.code !== input.code) {
        const duplicate = await tx.examination.findFirst({
          where: {
            instituteId: ctx.instituteId,
            code: input.code,
            id: { not: existing.id },
          },
          select: { id: true },
        });
        if (duplicate) {
          throw new DomainError(
            `Another examination already uses code '${input.code}'.`
          );
        }
      }

      // Explicitly preserve workflow/approval/publication metadata by updating only Phase 3 definition fields
      return tx.examination.update({
        where: { id: existing.id },
        data: {
          branchId: input.branchId,
          academicYearId: input.academicYearId,
          courseId: input.courseId,
          batchId: input.batchId ?? null,
          code: input.code,
          name: input.name,
          examType: input.examType,
          description: input.description ?? null,
          startDate: parseUtcDate(input.startDate),
          endDate: parseUtcDate(input.endDate),
          registrationDeadline: input.registrationDeadline
            ? parseUtcDate(input.registrationDeadline)
            : null,
          isActive: input.isActive,
        },
        select: {
          id: true,
          code: true,
          name: true,
          examType: true,
          branchId: true,
          isActive: true,
          resultStatus: true,
        },
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new DomainError(
        `Another examination already uses code '${input.code}'.`
      );
    }
    throw err;
  }

  await recordAuditLog({
    ctx,
    branchId: updated.branchId,
    action: "EXAMINATION_UPDATED",
    entityType: "Examination",
    entityId: updated.id,
    metadata: {
      code: updated.code,
      name: updated.name,
      examType: updated.examType,
      isActive: updated.isActive,
    },
  });

  return updated;
}

export async function toggleExaminationActiveRecord(
  ctx: AuthContext,
  examinationId: string,
  targetActive: boolean
) {
  assertNonPortalExamManager(ctx);

  if (!isValidUuid(examinationId)) {
    throw new DomainError("Invalid examination identifier.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.examination.findUnique({
      where: { id: examinationId },
      select: {
        id: true,
        instituteId: true,
        branchId: true,
        code: true,
        name: true,
        isActive: true,
        resultStatus: true,
      },
    });

    if (!existing || existing.instituteId !== ctx.instituteId) {
      throw new DomainError("Examination record not found.");
    }

    if (!canAccessBranch(ctx, existing.branchId)) {
      throw new AuthorizationError(
        "Forbidden: you do not have access to this examination's branch.",
        403
      );
    }

    if (existing.isActive === targetActive) {
      throw new DomainError(
        targetActive
          ? "Examination is already active."
          : "Examination is already inactive."
      );
    }

    return tx.examination.update({
      where: { id: existing.id },
      data: { isActive: targetActive },
      select: {
        id: true,
        code: true,
        name: true,
        branchId: true,
        isActive: true,
      },
    });
  });

  await recordAuditLog({
    ctx,
    branchId: updated.branchId,
    action: targetActive ? "EXAMINATION_ACTIVATED" : "EXAMINATION_DEACTIVATED",
    entityType: "Examination",
    entityId: updated.id,
    metadata: {
      code: updated.code,
      name: updated.name,
      isActive: updated.isActive,
    },
  });

  return updated;
}
