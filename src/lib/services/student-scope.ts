import type { Prisma, StudentStatus } from "@prisma/client";
import { buildBranchScopeFilter, type AuthContext } from "@/lib/auth/scope";

const VALID_STUDENT_STATUSES = new Set<StudentStatus>([
  "ACTIVE",
  "INACTIVE",
  "COMPLETED",
  "TRANSFERRED",
  "SUSPENDED",
]);

export interface StudentDirectoryFilters {
  search?: string;
  branchId?: string;
  courseId?: string;
  batchId?: string;
  academicYearId?: string;
  status?: StudentStatus | "ALL";
  sortBy?: "admissionDate" | "admissionNumber" | "fullName" | "createdAt";
  sortOrder?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export type StudentProfileAccessMode =
  | "FULL"
  | "FINANCIAL_LIMITED"
  | "ACADEMIC_LIMITED";

export function resolveStudentProfileAccessMode(
  ctx: Pick<AuthContext, "roles"> &
    Partial<Pick<AuthContext, "studentId" | "wardStudentIds">>,
  targetStudentId?: string
): StudentProfileAccessMode {
  const fullStaffRoles = [
    "SUPER_ADMIN",
    "INSTITUTE_ADMIN",
    "PRINCIPAL",
    "BRANCH_MANAGER",
    "ADMISSION_STAFF",
  ];
  if (ctx.roles.some((r) => fullStaffRoles.includes(r))) {
    return "FULL";
  }

  const hasStaffOrFacultyRole = ctx.roles.some(
    (r) => r !== "STUDENT" && r !== "PARENT"
  );

  // Portal-only actors (already restricted to self or linked wards)
  if (
    !hasStaffOrFacultyRole &&
    (ctx.roles.includes("STUDENT") || ctx.roles.includes("PARENT"))
  ) {
    return "FULL";
  }

  // Multi-role actors (e.g. ACCOUNTANT+PARENT or FACULTY+PARENT) only receive FULL access
  // on their own self or ward record — never across branch directories or bulk exports.
  if (targetStudentId) {
    if (ctx.roles.includes("STUDENT") && ctx.studentId === targetStudentId) {
      return "FULL";
    }
    if (
      ctx.roles.includes("PARENT") &&
      ctx.wardStudentIds?.includes(targetStudentId)
    ) {
      return "FULL";
    }
  }

  if (ctx.roles.includes("ACCOUNTANT")) {
    return "FINANCIAL_LIMITED";
  }
  return "ACADEMIC_LIMITED";
}

export function buildStudentWhereClause(
  ctx: Pick<
    AuthContext,
    | "instituteId"
    | "isGlobalScope"
    | "allowedBranchIds"
    | "roles"
    | "studentId"
    | "wardStudentIds"
  >,
  filters: StudentDirectoryFilters
): Prisma.StudentWhereInput {
  const scopeFilter = buildBranchScopeFilter(ctx, filters.branchId);
  const hasStaffOrFacultyRole = ctx.roles.some(
    (r) => r !== "STUDENT" && r !== "PARENT"
  );

  const where: Prisma.StudentWhereInput = {
    instituteId: ctx.instituteId,
    deletedAt: null,
  };

  if (hasStaffOrFacultyRole) {
    if (scopeFilter.branchId) {
      where.branchId = scopeFilter.branchId;
    }
  } else if (ctx.roles.includes("STUDENT")) {
    where.id = ctx.studentId ?? "00000000-0000-0000-0000-000000000000";
  } else if (ctx.roles.includes("PARENT")) {
    where.id = { in: ctx.wardStudentIds };
  } else {
    // Fail closed when no authorized roles are present
    where.id = "00000000-0000-0000-0000-000000000000";
  }

  if (filters.courseId && filters.courseId !== "ALL") {
    where.courseId = filters.courseId;
  }
  if (filters.batchId && filters.batchId !== "ALL") {
    where.batchId = filters.batchId;
  }
  if (filters.academicYearId && filters.academicYearId !== "ALL") {
    where.academicYearId = filters.academicYearId;
  }
  if (
    filters.status &&
    filters.status !== "ALL" &&
    VALID_STUDENT_STATUSES.has(filters.status)
  ) {
    where.academicStatus = filters.status;
  }

  const q = filters.search?.trim();
  if (q) {
    where.OR = [
      { admissionNumber: { contains: q, mode: "insensitive" } },
      { phone: { contains: q, mode: "insensitive" } },
      { user: { fullName: { contains: q, mode: "insensitive" } } },
      { user: { email: { contains: q, mode: "insensitive" } } },
    ];
  }

  return where;
}
