import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  buildBranchScopeFilter,
  canAccessBranch,
  hasNonPortalPermission,
  type AuthContext,
} from "@/lib/auth/scope";
import { resolveStudentProfileAccessMode } from "@/lib/services/student-scope";
import { isValidUuid } from "@/lib/validations/ids";
import {
  buildEnrollmentWhereClause,
  type EnrollmentDirectoryFilters,
} from "./enrollment-scope";

export interface LockedBatchRow {
  id: string;
  institute_id: string;
  branch_id: string;
  course_id: string;
  academic_year_id: string;
  code: string;
  name: string;
  max_capacity: number;
  is_active: boolean;
}

/**
 * Acquires PostgreSQL row locks (`FOR UPDATE`) on the target batch rows in deterministic
 * ascending UUID order inside an active transaction to prevent capacity overbooking and deadlocks.
 */
export async function lockBatchesInTx(
  tx: Prisma.TransactionClient,
  instituteId: string,
  batchIds: string[]
): Promise<Map<string, LockedBatchRow>> {
  const uniqueSorted = Array.from(new Set(batchIds.filter(isValidUuid))).sort();
  const locked = new Map<string, LockedBatchRow>();

  for (const batchId of uniqueSorted) {
    const rows = await tx.$queryRaw<LockedBatchRow[]>`
      SELECT
        "id",
        "institute_id",
        "branch_id",
        "course_id",
        "academic_year_id",
        "code",
        "name",
        "max_capacity",
        "is_active"
      FROM "batches"
      WHERE "id" = ${batchId}::uuid
        AND "institute_id" = ${instituteId}::uuid
      FOR UPDATE
    `;
    if (rows[0]) {
      locked.set(batchId, rows[0]);
    }
  }

  return locked;
}

export async function queryEnrollmentDirectory(
  ctx: AuthContext,
  filters: EnrollmentDirectoryFilters
) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 20));
  const where = buildEnrollmentWhereClause(ctx, filters);
  const accessMode = resolveStudentProfileAccessMode(ctx);

  const sortOrder = filters.sortOrder === "asc" ? "asc" : "desc";
  let orderBy: Prisma.StudentEnrollmentHistoryOrderByWithRelationInput[] = [
    { effectiveFrom: sortOrder },
    { createdAt: "desc" },
  ];
  if (filters.sortBy === "createdAt") {
    orderBy = [{ createdAt: sortOrder }];
  } else if (filters.sortBy === "status") {
    orderBy = [{ status: sortOrder }, { effectiveFrom: "desc" }];
  } else if (filters.sortBy === "studentName") {
    orderBy = [{ student: { user: { fullName: sortOrder } } }, { effectiveFrom: "desc" }];
  }

  const [items, totalCount] = await Promise.all([
    prisma.studentEnrollmentHistory.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        studentId: true,
        effectiveFrom: true,
        effectiveTo: true,
        isCurrent: true,
        status: true,
        notes: true,
        createdAt: true,
        student: {
          select: {
            id: true,
            admissionNumber: true,
            academicStatus: true,
            user: {
              select: {
                fullName: true,
                ...(accessMode === "FULL" ? { email: true } : {}),
              },
            },
          },
        },
        branch: { select: { id: true, code: true, name: true } },
        academicYear: { select: { id: true, code: true, name: true } },
        course: { select: { id: true, code: true, title: true } },
        batch: {
          select: {
            id: true,
            code: true,
            name: true,
            shift: true,
            maxCapacity: true,
          },
        },
      },
    }),
    prisma.studentEnrollmentHistory.count({ where }),
  ]);

  return {
    items,
    totalCount,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    accessMode,
  };
}

export async function getAuthorizedEnrollmentDetail(
  ctx: AuthContext,
  enrollmentId: string
) {
  if (!isValidUuid(enrollmentId)) {
    return { status: "NOT_FOUND" as const };
  }

  if (
    !hasNonPortalPermission(ctx, PERMISSIONS.STUDENTS_VIEW) ||
    !hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_VIEW)
  ) {
    return { status: "FORBIDDEN" as const };
  }

  const record = await prisma.studentEnrollmentHistory.findUnique({
    where: { id: enrollmentId },
    select: {
      id: true,
      studentId: true,
      branchId: true,
      academicYearId: true,
      courseId: true,
      batchId: true,
      effectiveFrom: true,
      effectiveTo: true,
      isCurrent: true,
      status: true,
      notes: true,
      createdAt: true,
      branch: { select: { id: true, code: true, name: true } },
      academicYear: {
        select: { id: true, code: true, name: true, startDate: true, endDate: true },
      },
      course: { select: { id: true, code: true, title: true, vertical: true } },
      batch: {
        select: {
          id: true,
          code: true,
          name: true,
          shift: true,
          maxCapacity: true,
          isActive: true,
        },
      },
      student: {
        select: {
          id: true,
          instituteId: true,
          branchId: true,
          batchId: true,
          courseId: true,
          academicYearId: true,
          admissionNumber: true,
          academicStatus: true,
          admissionDate: true,
          deletedAt: true,
          user: { select: { fullName: true, email: true } },
          phone: true,
          enrollmentHistory: {
            orderBy: [{ isCurrent: "desc" }, { effectiveFrom: "desc" }, { createdAt: "desc" }],
            include: {
              branch: { select: { code: true, name: true } },
              academicYear: { select: { code: true } },
              course: { select: { code: true, title: true } },
              batch: { select: { code: true, name: true } },
            },
          },
        },
      },
    },
  });

  if (
    !record ||
    record.student.deletedAt ||
    record.student.instituteId !== ctx.instituteId
  ) {
    return { status: "NOT_FOUND" as const };
  }

  if (!canAccessBranch(ctx, record.branchId)) {
    return { status: "FORBIDDEN" as const };
  }

  const accessMode = resolveStudentProfileAccessMode(ctx);
  const canManage =
    hasNonPortalPermission(ctx, PERMISSIONS.STUDENTS_MANAGE) &&
    hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_VIEW);
  const canAudit = hasNonPortalPermission(ctx, PERMISSIONS.AUDIT_VIEW);
  const branchScope = buildBranchScopeFilter(ctx);

  const [batchActiveCount, eligibleBatches, auditLogs] = await Promise.all([
    record.batchId
      ? prisma.student.count({
          where: {
            instituteId: ctx.instituteId,
            batchId: record.batchId,
            deletedAt: null,
            academicStatus: "ACTIVE",
          },
        })
      : Promise.resolve(0),
    canManage
      ? prisma.batch.findMany({
          where: {
            ...branchScope,
            isActive: true,
            branch: { isActive: true },
            course: { isActive: true },
            academicYear: { isActive: true },
          },
          orderBy: [{ branch: { code: "asc" } }, { name: "asc" }],
          select: {
            id: true,
            branchId: true,
            courseId: true,
            academicYearId: true,
            code: true,
            name: true,
            shift: true,
            maxCapacity: true,
            branch: { select: { code: true, name: true } },
            course: { select: { code: true, title: true } },
            academicYear: { select: { code: true } },
            _count: {
              select: {
                students: {
                  where: { deletedAt: null, academicStatus: "ACTIVE" },
                },
              },
            },
          },
        })
      : Promise.resolve([]),
    canAudit
      ? prisma.auditLog.findMany({
          where: {
            instituteId: ctx.instituteId,
            entityType: "Student",
            entityId: record.studentId,
            action: {
              in: [
                "STUDENT_ADMITTED",
                "STUDENT_ENROLLED",
                "STUDENT_BATCH_TRANSFERRED",
                "STUDENT_BATCH_WITHDRAWN",
                "STUDENT_UPDATED",
              ],
            },
          },
          orderBy: { createdAt: "desc" },
          take: 25,
          select: {
            id: true,
            action: true,
            actorEmail: true,
            metadata: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
  ]);

  return {
    status: "OK" as const,
    record,
    batchActiveCount,
    eligibleBatches,
    auditLogs,
    accessMode,
    canManage,
  };
}

export async function getBatchAllocationOptions(ctx: AuthContext) {
  const branchScope = buildBranchScopeFilter(ctx);

  const [students, branches, academicYears, courses, batches] = await Promise.all([
    prisma.student.findMany({
      where: {
        ...branchScope,
        deletedAt: null,
        academicStatus: "ACTIVE",
      },
      orderBy: [{ user: { fullName: "asc" } }],
      take: 300,
      select: {
        id: true,
        admissionNumber: true,
        branchId: true,
        courseId: true,
        academicYearId: true,
        batchId: true,
        user: { select: { fullName: true } },
        branch: { select: { code: true } },
        batch: { select: { code: true, name: true } },
      },
    }),
    prisma.branch.findMany({
      where: ctx.isGlobalScope
        ? { instituteId: ctx.instituteId, isActive: true }
        : {
            instituteId: ctx.instituteId,
            isActive: true,
            id: { in: ctx.allowedBranchIds },
          },
      select: { id: true, code: true, name: true },
      orderBy: [{ isHeadquarters: "desc" }, { name: "asc" }],
    }),
    prisma.academicYear.findMany({
      where: { instituteId: ctx.instituteId, isActive: true },
      select: {
        id: true,
        code: true,
        name: true,
        startDate: true,
        endDate: true,
        isCurrent: true,
      },
      orderBy: { startDate: "desc" },
    }),
    prisma.course.findMany({
      where: { instituteId: ctx.instituteId, isActive: true },
      select: { id: true, code: true, title: true, vertical: true },
      orderBy: { title: "asc" },
    }),
    prisma.batch.findMany({
      where: {
        ...branchScope,
        isActive: true,
        branch: { isActive: true },
        course: { isActive: true },
        academicYear: { isActive: true },
      },
      orderBy: [{ branch: { code: "asc" } }, { name: "asc" }],
      select: {
        id: true,
        branchId: true,
        courseId: true,
        academicYearId: true,
        code: true,
        name: true,
        shift: true,
        maxCapacity: true,
        branch: { select: { code: true, name: true } },
        course: { select: { code: true, title: true } },
        academicYear: { select: { code: true } },
        _count: {
          select: {
            students: {
              where: { deletedAt: null, academicStatus: "ACTIVE" },
            },
          },
        },
      },
    }),
  ]);

  return { students, branches, academicYears, courses, batches };
}
