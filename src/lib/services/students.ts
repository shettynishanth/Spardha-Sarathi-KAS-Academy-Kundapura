import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  canAccessStudentRecord,
  hasNonPortalPermission,
  type AuthContext,
} from "@/lib/auth/scope";
import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  buildStudentWhereClause,
  resolveStudentProfileAccessMode,
  type StudentDirectoryFilters,
  type StudentProfileAccessMode,
} from "./student-scope";

export {
  buildStudentWhereClause,
  resolveStudentProfileAccessMode,
  type StudentDirectoryFilters,
  type StudentProfileAccessMode,
};

export async function queryStudentDirectory(
  ctx: AuthContext,
  filters: StudentDirectoryFilters
) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 20));
  const where = buildStudentWhereClause(ctx, filters);

  const sortOrder = filters.sortOrder === "asc" ? "asc" : "desc";
  let orderBy: Prisma.StudentOrderByWithRelationInput = { createdAt: sortOrder };
  if (filters.sortBy === "admissionDate") {
    orderBy = { admissionDate: sortOrder };
  } else if (filters.sortBy === "admissionNumber") {
    orderBy = { admissionNumber: sortOrder };
  } else if (filters.sortBy === "fullName") {
    orderBy = { user: { fullName: sortOrder } };
  }

  const [items, totalCount] = await Promise.all([
    prisma.student.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        admissionNumber: true,
        phone: true,
        admissionDate: true,
        academicStatus: true,
        photoDocumentId: true,
        user: {
          select: { fullName: true, email: true },
        },
        branch: {
          select: { id: true, code: true, name: true },
        },
        course: {
          select: { id: true, code: true, title: true },
        },
        batch: {
          select: { id: true, code: true, name: true },
        },
        academicYear: {
          select: { id: true, code: true },
        },
      },
    }),
    prisma.student.count({ where }),
  ]);

  return {
    items,
    totalCount,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
  };
}

export async function getAuthorizedStudentProfile(
  ctx: AuthContext,
  studentId: string
) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: {
      user: { select: { id: true, fullName: true, email: true, status: true } },
      branch: { select: { id: true, code: true, name: true, city: true } },
      academicYear: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, title: true, vertical: true } },
      batch: { select: { id: true, code: true, name: true, shift: true } },
      guardians: {
        include: {
          guardian: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              email: true,
              address: true,
              userId: true,
            },
          },
        },
        orderBy: [{ isPrimaryContact: "desc" }, { createdAt: "asc" }],
      },
      enrollmentHistory: {
        include: {
          branch: { select: { code: true, name: true } },
          course: { select: { code: true, title: true } },
          batch: { select: { code: true, name: true } },
          academicYear: { select: { code: true } },
        },
        orderBy: [{ isCurrent: "desc" }, { effectiveFrom: "desc" }],
      },
      statusHistory: {
        include: {
          changedBy: { select: { fullName: true, email: true } },
        },
        orderBy: { changedAt: "desc" },
      },
      documents: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          category: true,
          title: true,
          fileName: true,
          mimeType: true,
          fileSizeBytes: true,
          createdAt: true,
        },
      },
    },
  });

  if (!student || student.deletedAt) {
    return { status: "NOT_FOUND" as const };
  }

  const allowed = canAccessStudentRecord(
    ctx,
    {
      instituteId: student.instituteId,
      branchId: student.branchId,
      studentId: student.id,
    },
    ctx.instituteId
  );

  if (!allowed) {
    return { status: "FORBIDDEN" as const };
  }

  const accessMode = resolveStudentProfileAccessMode(ctx, student.id);

  const auditLogs =
    accessMode === "FULL" && hasNonPortalPermission(ctx, PERMISSIONS.AUDIT_VIEW)
      ? await prisma.auditLog.findMany({
          where: {
            instituteId: ctx.instituteId,
            entityType: "Student",
            entityId: student.id,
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
      : [];

  return {
    status: "OK" as const,
    accessMode,
    student,
    auditLogs,
  };
}
