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
import { isValidUuid, NIL_UUID, sanitizeUuidFilter } from "@/lib/validations/ids";
import {
  buildBatchWhereClause,
  buildCourseWhereClause,
  type BatchDirectoryFilters,
  type CourseDirectoryFilters,
} from "./academic-scope";

export async function queryCourseDirectory(
  ctx: AuthContext,
  filters: CourseDirectoryFilters
) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 20));
  const where = buildCourseWhereClause(ctx, filters);
  const branchScope =
    ctx.roles.length === 0
      ? { instituteId: ctx.instituteId, branchId: { in: [] as string[] } }
      : buildBranchScopeFilter(ctx, sanitizeUuidFilter(filters.branchId));

  const sortOrder = filters.sortOrder === "asc" ? "asc" : "desc";
  let orderBy: Prisma.CourseOrderByWithRelationInput = { createdAt: sortOrder };
  if (filters.sortBy === "code") {
    orderBy = { code: sortOrder };
  } else if (filters.sortBy === "title") {
    orderBy = { title: sortOrder };
  } else if (filters.sortBy === "durationMonths") {
    orderBy = { durationMonths: sortOrder };
  }

  const [items, totalCount] = await Promise.all([
    prisma.course.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        code: true,
        title: true,
        vertical: true,
        durationMonths: true,
        isActive: true,
        createdAt: true,
        _count: {
          select: {
            batches: {
              where: {
                instituteId: ctx.instituteId,
                ...(branchScope.branchId ? { branchId: branchScope.branchId } : {}),
              },
            },
            students: {
              where: {
                instituteId: ctx.instituteId,
                deletedAt: null,
                academicStatus: "ACTIVE",
                ...(branchScope.branchId ? { branchId: branchScope.branchId } : {}),
              },
            },
          },
        },
      },
    }),
    prisma.course.count({ where }),
  ]);

  return {
    items,
    totalCount,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
  };
}

export async function getAuthorizedCourseDetail(
  ctx: AuthContext,
  courseId: string
) {
  if (!isValidUuid(courseId)) {
    return { status: "NOT_FOUND" as const };
  }

  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: {
      id: true,
      instituteId: true,
      code: true,
      title: true,
      vertical: true,
      durationMonths: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!course || course.instituteId !== ctx.instituteId) {
    return { status: "NOT_FOUND" as const };
  }

  const hasStaffBatchView = hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_VIEW);
  const branchScope =
    ctx.roles.length === 0
      ? { instituteId: ctx.instituteId, branchId: { in: [] as string[] } }
      : buildBranchScopeFilter(ctx);

  const canAudit = hasNonPortalPermission(ctx, PERMISSIONS.AUDIT_VIEW);

  const [batches, activeEnrollmentCount, auditLogs] = await Promise.all([
    prisma.batch.findMany({
      where: {
        instituteId: ctx.instituteId,
        courseId: course.id,
        ...(branchScope.branchId ? { branchId: branchScope.branchId } : {}),
        ...(!hasStaffBatchView ? { isActive: true } : {}),
      },
      orderBy: [{ isActive: "desc" }, { code: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        shift: true,
        maxCapacity: true,
        isActive: true,
        branch: { select: { id: true, code: true, name: true } },
        academicYear: {
          select: { id: true, code: true, name: true, startDate: true, endDate: true },
        },
        _count: {
          select: {
            students: {
              where: { deletedAt: null, academicStatus: "ACTIVE" },
            },
          },
        },
      },
    }),
    prisma.student.count({
      where: {
        instituteId: ctx.instituteId,
        courseId: course.id,
        deletedAt: null,
        academicStatus: "ACTIVE",
        ...(branchScope.branchId ? { branchId: branchScope.branchId } : {}),
      },
    }),
    canAudit
      ? prisma.auditLog.findMany({
          where: {
            instituteId: ctx.instituteId,
            entityType: "Course",
            entityId: course.id,
          },
          orderBy: { createdAt: "desc" },
          take: 25,
          select: {
            id: true,
            action: true,
            actorEmail: true,
            actorRole: true,
            metadata: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
  ]);

  return {
    status: "OK" as const,
    course,
    batches,
    activeEnrollmentCount,
    auditLogs,
  };
}

export async function queryBatchDirectory(
  ctx: AuthContext,
  filters: BatchDirectoryFilters
) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 20));
  const where = buildBatchWhereClause(ctx, filters);

  const sortOrder = filters.sortOrder === "asc" ? "asc" : "desc";
  let orderBy: Prisma.BatchOrderByWithRelationInput = { createdAt: sortOrder };
  if (filters.sortBy === "code") {
    orderBy = { code: sortOrder };
  } else if (filters.sortBy === "name") {
    orderBy = { name: sortOrder };
  } else if (filters.sortBy === "maxCapacity") {
    orderBy = { maxCapacity: sortOrder };
  }

  const [items, totalCount] = await Promise.all([
    prisma.batch.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        code: true,
        name: true,
        shift: true,
        maxCapacity: true,
        isActive: true,
        createdAt: true,
        branch: { select: { id: true, code: true, name: true } },
        course: { select: { id: true, code: true, title: true, vertical: true } },
        academicYear: {
          select: { id: true, code: true, name: true, startDate: true, endDate: true },
        },
        _count: {
          select: {
            students: {
              where: { deletedAt: null, academicStatus: "ACTIVE" },
            },
            facultyAssignments: true,
          },
        },
      },
    }),
    prisma.batch.count({ where }),
  ]);

  return {
    items,
    totalCount,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
  };
}

export async function getAuthorizedBatchDetail(
  ctx: AuthContext,
  batchId: string
) {
  if (!isValidUuid(batchId)) {
    return { status: "NOT_FOUND" as const };
  }

  const batch = await prisma.batch.findUnique({
    where: { id: batchId },
    select: {
      id: true,
      instituteId: true,
      branchId: true,
      courseId: true,
      academicYearId: true,
      code: true,
      name: true,
      shift: true,
      maxCapacity: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
      branch: { select: { id: true, code: true, name: true, city: true, isActive: true } },
      course: {
        select: {
          id: true,
          code: true,
          title: true,
          vertical: true,
          durationMonths: true,
          isActive: true,
        },
      },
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
      facultyAssignments: {
        select: {
          id: true,
          subject: true,
          assignedAt: true,
          faculty: {
            select: {
              id: true,
              specialization: true,
              user: { select: { fullName: true } },
              staff: {
                select: {
                  employeeCode: true,
                  status: true,
                  deletedAt: true,
                },
              },
            },
          },
        },
        orderBy: { assignedAt: "desc" },
      },
    },
  });

  if (!batch || batch.instituteId !== ctx.instituteId) {
    return { status: "NOT_FOUND" as const };
  }

  if (!canAccessBranch(ctx, batch.branchId)) {
    return { status: "FORBIDDEN" as const };
  }

  const hasStaffStudentsView = hasNonPortalPermission(ctx, PERMISSIONS.STUDENTS_VIEW);
  const studentAccessMode = resolveStudentProfileAccessMode(ctx);
  const canAudit = hasNonPortalPermission(ctx, PERMISSIONS.AUDIT_VIEW);

  const [activeStudentCount, enrolledStudents, auditLogs] = await Promise.all([
    prisma.student.count({
      where: {
        instituteId: ctx.instituteId,
        batchId: batch.id,
        deletedAt: null,
        academicStatus: "ACTIVE",
      },
    }),
    hasStaffStudentsView
      ? prisma.student.findMany({
          where: {
            instituteId: ctx.instituteId,
            batchId: batch.id,
            deletedAt: null,
          },
          orderBy: { admissionNumber: "asc" },
          take: 100,
          select: {
            id: true,
            admissionNumber: true,
            academicStatus: true,
            admissionDate: true,
            user: {
              select: {
                fullName: true,
                ...(studentAccessMode === "FULL" ? { email: true } : {}),
              },
            },
            ...(studentAccessMode === "FULL" ? { phone: true } : {}),
          },
        })
      : Promise.resolve([]),
    canAudit
      ? prisma.auditLog.findMany({
          where: {
            instituteId: ctx.instituteId,
            entityType: "Batch",
            entityId: batch.id,
          },
          orderBy: { createdAt: "desc" },
          take: 25,
          select: {
            id: true,
            action: true,
            actorEmail: true,
            actorRole: true,
            metadata: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
  ]);

  const activeFacultyAssignments = batch.facultyAssignments.filter(
    (fa) => !fa.faculty.staff.deletedAt
  );

  return {
    status: "OK" as const,
    batch: {
      ...batch,
      facultyAssignments: activeFacultyAssignments,
    },
    activeStudentCount,
    enrolledStudents,
    studentAccessMode,
    auditLogs,
    canViewRoster: hasStaffStudentsView,
  };
}

export { NIL_UUID };
