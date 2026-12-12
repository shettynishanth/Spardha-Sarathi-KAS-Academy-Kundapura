import type { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  buildBranchScopeFilter,
  hasNonPortalPermission,
  isPortalRole,
  type AuthContext,
} from "@/lib/auth/scope";
import { NIL_UUID, sanitizeUuidFilter } from "@/lib/validations/ids";
import {
  BATCH_SHIFTS,
  COURSE_VERTICALS,
  type BatchShiftType,
  type CourseVerticalType,
} from "@/lib/validations/stage4a";

const VALID_VERTICALS = new Set<string>(COURSE_VERTICALS);
const VALID_SHIFTS = new Set<string>(BATCH_SHIFTS);

export type ActiveStatusFilter = "ALL" | "ACTIVE" | "ARCHIVED";

export interface CourseDirectoryFilters {
  search?: string;
  vertical?: string;
  branchId?: string;
  status?: string;
  sortBy?: "createdAt" | "code" | "title" | "durationMonths";
  sortOrder?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export interface BatchDirectoryFilters {
  search?: string;
  branchId?: string;
  courseId?: string;
  academicYearId?: string;
  shift?: string;
  status?: string;
  sortBy?: "createdAt" | "code" | "name" | "maxCapacity";
  sortOrder?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export function parseCourseVerticalFilter(
  value: string | null | undefined
): CourseVerticalType | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed === "ALL") return undefined;
  return VALID_VERTICALS.has(trimmed) ? (trimmed as CourseVerticalType) : undefined;
}

export function parseBatchShiftFilter(
  value: string | null | undefined
): BatchShiftType | undefined {
  const trimmed = value?.trim().toUpperCase();
  if (!trimmed || trimmed === "ALL") return undefined;
  return VALID_SHIFTS.has(trimmed) ? (trimmed as BatchShiftType) : undefined;
}

export function parseActiveBooleanFilter(
  value: string | null | undefined
): boolean | undefined {
  const trimmed = value?.trim().toUpperCase();
  if (!trimmed || trimmed === "ALL") return undefined;
  if (trimmed === "ACTIVE") return true;
  if (trimmed === "ARCHIVED" || trimmed === "INACTIVE") return false;
  return undefined;
}

export function buildCourseWhereClause(
  ctx: Pick<
    AuthContext,
    "instituteId" | "isGlobalScope" | "allowedBranchIds" | "roles" | "permissions"
  >,
  filters: CourseDirectoryFilters
): Prisma.CourseWhereInput {
  if (ctx.roles.length === 0) {
    return { instituteId: ctx.instituteId, id: NIL_UUID };
  }

  const where: Prisma.CourseWhereInput = {
    instituteId: ctx.instituteId,
  };

  const hasStaffView = hasNonPortalPermission(ctx, PERMISSIONS.COURSES_VIEW);
  const safeActive = parseActiveBooleanFilter(filters.status);
  if (!hasStaffView && ctx.roles.some((r) => isPortalRole(r))) {
    // Portal users can browse active catalog courses only
    where.isActive = true;
  } else if (typeof safeActive === "boolean") {
    where.isActive = safeActive;
  }

  const vertical = parseCourseVerticalFilter(filters.vertical);
  if (vertical) {
    where.vertical = vertical;
  }

  const safeBranchId = sanitizeUuidFilter(filters.branchId);
  if (safeBranchId) {
    const scope = buildBranchScopeFilter(ctx, safeBranchId);
    where.batches = {
      some: {
        instituteId: ctx.instituteId,
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
      },
    };
  }

  const q = filters.search?.trim();
  if (q) {
    where.OR = [
      { code: { contains: q, mode: "insensitive" } },
      { title: { contains: q, mode: "insensitive" } },
      { vertical: { contains: q, mode: "insensitive" } },
    ];
  }

  return where;
}

export function buildBatchWhereClause(
  ctx: Pick<
    AuthContext,
    "instituteId" | "isGlobalScope" | "allowedBranchIds" | "roles" | "permissions"
  >,
  filters: BatchDirectoryFilters
): Prisma.BatchWhereInput {
  if (ctx.roles.length === 0) {
    return { instituteId: ctx.instituteId, id: NIL_UUID };
  }

  const safeBranchId = sanitizeUuidFilter(filters.branchId);
  const scopeFilter = buildBranchScopeFilter(ctx, safeBranchId);
  const hasStaffView = hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_VIEW);

  const where: Prisma.BatchWhereInput = {
    instituteId: ctx.instituteId,
    ...(scopeFilter.branchId ? { branchId: scopeFilter.branchId } : {}),
  };

  const safeCourseId = sanitizeUuidFilter(filters.courseId);
  if (safeCourseId) {
    where.courseId = safeCourseId;
  }

  const safeYearId = sanitizeUuidFilter(filters.academicYearId);
  if (safeYearId) {
    where.academicYearId = safeYearId;
  }

  const shift = parseBatchShiftFilter(filters.shift);
  if (shift) {
    where.shift = shift;
  }

  const safeActive = parseActiveBooleanFilter(filters.status);
  if (!hasStaffView && ctx.roles.some((r) => isPortalRole(r))) {
    where.isActive = true;
  } else if (typeof safeActive === "boolean") {
    where.isActive = safeActive;
  }

  const q = filters.search?.trim();
  if (q) {
    where.OR = [
      { code: { contains: q, mode: "insensitive" } },
      { name: { contains: q, mode: "insensitive" } },
      { course: { title: { contains: q, mode: "insensitive" } } },
      { course: { code: { contains: q, mode: "insensitive" } } },
    ];
  }

  return where;
}

export function evaluateCourseArchiveSafety(params: {
  targetActive: boolean;
  activeBatchCount: number;
  activeStudentCount: number;
}): { allowed: boolean; reason?: string } {
  if (params.targetActive) {
    return { allowed: true };
  }
  if (params.activeBatchCount > 0) {
    return {
      allowed: false,
      reason: `Cannot archive course while ${params.activeBatchCount} active batch(es) exist. Archive or reassign active batches first.`,
    };
  }
  if (params.activeStudentCount > 0) {
    return {
      allowed: false,
      reason: `Cannot archive course while ${params.activeStudentCount} active enrolled student(s) remain assigned.`,
    };
  }
  return { allowed: true };
}

export function evaluateBatchArchiveSafety(params: {
  targetActive: boolean;
  activeStudentCount: number;
}): { allowed: boolean; reason?: string } {
  if (params.targetActive) {
    return { allowed: true };
  }
  if (params.activeStudentCount > 0) {
    return {
      allowed: false,
      reason: `Cannot archive batch while ${params.activeStudentCount} active student(s) are enrolled. Transfer or update those students first.`,
    };
  }
  return { allowed: true };
}

export function evaluateBatchCapacitySafety(params: {
  maxCapacity: number;
  currentActiveStudentCount: number;
}): { allowed: boolean; reason?: string } {
  if (!Number.isInteger(params.maxCapacity) || params.maxCapacity < 1 || params.maxCapacity > 500) {
    return {
      allowed: false,
      reason: "Batch capacity must be a whole number between 1 and 500.",
    };
  }
  if (params.maxCapacity < params.currentActiveStudentCount) {
    return {
      allowed: false,
      reason: `Cannot reduce capacity to ${params.maxCapacity}: ${params.currentActiveStudentCount} active student(s) are currently enrolled in this batch.`,
    };
  }
  return { allowed: true };
}

export function validateBatchDateRange(
  startDate: Date,
  endDate: Date
): { valid: boolean; reason?: string } {
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return { valid: false, reason: "Academic session dates are invalid." };
  }
  if (endDate <= startDate) {
    return {
      valid: false,
      reason: "Session end date must be strictly after start date.",
    };
  }
  return { valid: true };
}

export function evaluateBatchActivationSafety(params: {
  branchIsActive: boolean;
  courseIsActive: boolean;
  academicYearIsActive: boolean;
  academicYearStartDate: Date;
  academicYearEndDate: Date;
}): { allowed: boolean; reason?: string } {
  if (!params.branchIsActive) {
    return {
      allowed: false,
      reason: "Cannot link batch to an inactive branch.",
    };
  }
  if (!params.courseIsActive) {
    return {
      allowed: false,
      reason: "Cannot link batch to an archived or inactive course.",
    };
  }
  if (!params.academicYearIsActive) {
    return {
      allowed: false,
      reason: "Cannot link batch to an inactive academic year.",
    };
  }
  const dateCheck = validateBatchDateRange(
    params.academicYearStartDate,
    params.academicYearEndDate
  );
  if (!dateCheck.valid) {
    return { allowed: false, reason: dateCheck.reason };
  }
  return { allowed: true };
}
