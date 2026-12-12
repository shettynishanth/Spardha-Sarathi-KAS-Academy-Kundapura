import type { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  buildBranchScopeFilter,
  hasNonPortalPermission,
  hasPortalPermission,
  isPortalRole,
  type AuthContext,
} from "@/lib/auth/scope";
import { NIL_UUID, sanitizeUuidFilter } from "@/lib/validations/ids";
import {
  ATTENDANCE_STATUS_VALUES,
  type AttendanceStatusType,
} from "@/lib/validations/stage4c";

const VALID_ATTENDANCE_STATUSES = new Set<string>(ATTENDANCE_STATUS_VALUES);

export const DEFAULT_LOW_ATTENDANCE_THRESHOLD = 75;

export interface AttendanceSummaryCounts {
  present: number;
  late: number;
  absent: number;
  onLeave: number;
  totalMarked: number;
  eligibleDenominator: number;
  attendancePercentage: number | null;
}

/**
 * Computes consistent attendance counts and percentage across all dashboards,
 * registers, reports, and student profiles.
 *
 * Policy:
 *   Attendance Percentage = (PRESENT + LATE) / (PRESENT + ABSENT + LATE) * 100
 *   ON_LEAVE is excluded from the denominator.
 *   Returns `null` when eligibleDenominator is 0 (no division-by-zero).
 */
export function computeAttendanceSummary(
  statuses: Iterable<AttendanceStatusType>
): AttendanceSummaryCounts {
  let present = 0;
  let late = 0;
  let absent = 0;
  let onLeave = 0;

  for (const status of statuses) {
    if (status === "PRESENT") present += 1;
    else if (status === "LATE") late += 1;
    else if (status === "ABSENT") absent += 1;
    else if (status === "ON_LEAVE") onLeave += 1;
  }

  const totalMarked = present + late + absent + onLeave;
  const eligibleDenominator = present + absent + late;
  const attendancePercentage =
    eligibleDenominator === 0
      ? null
      : Number((((present + late) / eligibleDenominator) * 100).toFixed(1));

  return {
    present,
    late,
    absent,
    onLeave,
    totalMarked,
    eligibleDenominator,
    attendancePercentage,
  };
}

export function computeSummaryFromCounts(counts: {
  present: number;
  late: number;
  absent: number;
  onLeave: number;
}): AttendanceSummaryCounts {
  const present = Math.max(0, counts.present);
  const late = Math.max(0, counts.late);
  const absent = Math.max(0, counts.absent);
  const onLeave = Math.max(0, counts.onLeave);
  const totalMarked = present + late + absent + onLeave;
  const eligibleDenominator = present + absent + late;
  const attendancePercentage =
    eligibleDenominator === 0
      ? null
      : Number((((present + late) / eligibleDenominator) * 100).toFixed(1));

  return {
    present,
    late,
    absent,
    onLeave,
    totalMarked,
    eligibleDenominator,
    attendancePercentage,
  };
}

export function formatAttendancePercentage(value: number | null): string {
  return value === null ? "—" : `${value.toFixed(1)}%`;
}

export function isLowAttendancePercentage(
  percentage: number | null,
  threshold = DEFAULT_LOW_ATTENDANCE_THRESHOLD
): boolean {
  return percentage !== null && percentage < threshold;
}

export function parseAttendanceStatusFilter(
  value: string | null | undefined
): AttendanceStatusType | undefined {
  const trimmed = value?.trim().toUpperCase();
  if (!trimmed || trimmed === "ALL") return undefined;
  return VALID_ATTENDANCE_STATUSES.has(trimmed)
    ? (trimmed as AttendanceStatusType)
    : undefined;
}

export interface AttendanceActorCapabilities {
  hasAnyRole: boolean;
  isPortalOnly: boolean;
  canViewStaffAttendance: boolean;
  canViewPortalAttendance: boolean;
  canMarkAttendance: boolean;
  canManageCorrections: boolean;
  requiresFacultyBatchFilter: boolean;
}

/**
 * Resolves exact RBAC capabilities for Stage 4C Attendance.
 * - Portal-only users (STUDENT / PARENT) are strictly read-only on self / linked wards.
 * - FACULTY without global scope or `attendance:manage` is restricted to assigned batches.
 */
export function resolveAttendanceActorCapabilities(
  ctx: Pick<AuthContext, "roles" | "permissions" | "isGlobalScope">
): AttendanceActorCapabilities {
  const hasAnyRole = ctx.roles.length > 0;
  const isPortalOnly = hasAnyRole && ctx.roles.every((r) => isPortalRole(r));
  const canViewStaffAttendance = hasNonPortalPermission(
    ctx,
    PERMISSIONS.ATTENDANCE_VIEW
  );
  const canViewPortalAttendance =
    hasPortalPermission(ctx, "STUDENT", PERMISSIONS.ATTENDANCE_VIEW) ||
    hasPortalPermission(ctx, "PARENT", PERMISSIONS.ATTENDANCE_VIEW);
  const canMarkAttendance = hasNonPortalPermission(
    ctx,
    PERMISSIONS.ATTENDANCE_MARK
  );
  const canManageCorrections = hasNonPortalPermission(
    ctx,
    PERMISSIONS.ATTENDANCE_MANAGE
  );

  // If actor's staff access comes from FACULTY and they do not hold global scope or
  // elevated non-portal attendance:manage authority, restrict to assigned batches.
  const hasAdministrativeRole = ctx.roles.some(
    (r) =>
      r === "SUPER_ADMIN" ||
      r === "INSTITUTE_ADMIN" ||
      r === "PRINCIPAL" ||
      r === "BRANCH_MANAGER"
  );
  const requiresFacultyBatchFilter =
    !isPortalOnly &&
    !ctx.isGlobalScope &&
    !hasAdministrativeRole &&
    !canManageCorrections &&
    ctx.roles.includes("FACULTY");

  return {
    hasAnyRole,
    isPortalOnly,
    canViewStaffAttendance,
    canViewPortalAttendance,
    canMarkAttendance,
    canManageCorrections,
    requiresFacultyBatchFilter,
  };
}

export interface AttendanceRegisterFilters {
  search?: string;
  branchId?: string;
  courseId?: string;
  batchId?: string;
  academicYearId?: string;
  studentId?: string;
  status?: string;
  date?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: "attendanceDate" | "studentName" | "status" | "createdAt";
  sortOrder?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export function buildAttendanceRecordWhereClause(
  ctx: Pick<
    AuthContext,
    | "instituteId"
    | "isGlobalScope"
    | "allowedBranchIds"
    | "roles"
    | "permissions"
    | "studentId"
    | "wardStudentIds"
  >,
  filters: AttendanceRegisterFilters,
  assignedFacultyBatchIds?: string[] | null
): Prisma.AttendanceRecordWhereInput {
  const caps = resolveAttendanceActorCapabilities(ctx);
  if (!caps.hasAnyRole) {
    return { id: NIL_UUID };
  }

  let where: Prisma.AttendanceRecordWhereInput;

  if (caps.canViewStaffAttendance) {
    const safeBranchId = sanitizeUuidFilter(filters.branchId);
    const branchScope = buildBranchScopeFilter(ctx, safeBranchId);
    where = {
      instituteId: ctx.instituteId,
      ...(branchScope.branchId ? { branchId: branchScope.branchId } : {}),
    };

    if (caps.requiresFacultyBatchFilter) {
      const allowed = assignedFacultyBatchIds ?? [];
      where.batchId =
        allowed.length > 0 ? { in: allowed } : { in: [NIL_UUID] };
    }
  } else if (caps.canViewPortalAttendance) {
    const allowedStudents = new Set<string>();
    if (hasPortalPermission(ctx, "STUDENT", PERMISSIONS.ATTENDANCE_VIEW) && ctx.studentId) {
      allowedStudents.add(ctx.studentId);
    }
    if (hasPortalPermission(ctx, "PARENT", PERMISSIONS.ATTENDANCE_VIEW)) {
      for (const wid of ctx.wardStudentIds) {
        allowedStudents.add(wid);
      }
    }
    const ids = Array.from(allowedStudents);
    where = {
      instituteId: ctx.instituteId,
      studentId: ids.length > 0 ? { in: ids } : { in: [NIL_UUID] },
    };
  } else {
    return { id: NIL_UUID };
  }

  const safeCourseId = sanitizeUuidFilter(filters.courseId);
  if (safeCourseId) where.courseId = safeCourseId;

  const safeYearId = sanitizeUuidFilter(filters.academicYearId);
  if (safeYearId) where.academicYearId = safeYearId;

  const safeStudentId = sanitizeUuidFilter(filters.studentId);
  if (safeStudentId) {
    if (caps.canViewPortalAttendance && !caps.canViewStaffAttendance) {
      // Intersect requested studentId with own/ward list so portal actor cannot widen scope
      const allowed = new Set<string>([
        ...(ctx.studentId ? [ctx.studentId] : []),
        ...ctx.wardStudentIds,
      ]);
      where.studentId = allowed.has(safeStudentId) ? safeStudentId : NIL_UUID;
    } else {
      where.studentId = safeStudentId;
    }
  }

  const safeBatchId = sanitizeUuidFilter(filters.batchId);
  if (safeBatchId) {
    if (caps.requiresFacultyBatchFilter) {
      const allowed = new Set(assignedFacultyBatchIds ?? []);
      where.batchId = allowed.has(safeBatchId) ? safeBatchId : NIL_UUID;
    } else {
      where.batchId = safeBatchId;
    }
  }

  const status = parseAttendanceStatusFilter(filters.status);
  if (status) {
    where.status = status;
  }

  const exactDate = filters.date?.trim();
  if (exactDate && /^\d{4}-\d{2}-\d{2}$/.test(exactDate)) {
    where.attendanceDate = new Date(`${exactDate}T00:00:00.000Z`);
  } else {
    const dateFilter: Prisma.DateTimeFilter = {};
    if (filters.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateFrom.trim())) {
      dateFilter.gte = new Date(`${filters.dateFrom.trim()}T00:00:00.000Z`);
    }
    if (filters.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateTo.trim())) {
      dateFilter.lte = new Date(`${filters.dateTo.trim()}T00:00:00.000Z`);
    }
    if (dateFilter.gte || dateFilter.lte) {
      where.attendanceDate = dateFilter;
    }
  }

  const q = filters.search?.trim();
  if (q) {
    where.OR = [
      { student: { admissionNumber: { contains: q, mode: "insensitive" } } },
      { student: { user: { fullName: { contains: q, mode: "insensitive" } } } },
      { batch: { code: { contains: q, mode: "insensitive" } } },
      { batch: { name: { contains: q, mode: "insensitive" } } },
    ];
  }

  return where;
}

export interface EnrollmentDateCandidate {
  batchId: string | null;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  isCurrent: boolean;
  status: string;
}

/**
 * Checks whether a student has a valid date-effective enrollment in `targetBatchId`
 * on `attendanceDateStr` (`YYYY-MM-DD`).
 * - `effectiveFrom <= attendanceDateStr`
 * - If closed (`effectiveTo` set) with status WITHDRAWN / TRANSFERRED / COMPLETED / INACTIVE,
 *   the student is excluded from `effectiveTo` onward (`attendanceDateStr < effectiveTo`).
 * - If WITHDRAWN without `effectiveTo`, ineligible.
 */
export function isEnrollmentEligibleForAttendanceDate(params: {
  studentDeletedAt: Date | null;
  studentAcademicStatus: string;
  targetBatchId: string;
  attendanceDateStr: string;
  enrollmentHistory: EnrollmentDateCandidate[];
  hasExistingRecordInBatchDate?: boolean;
}): { eligible: boolean; reason?: string } {
  if (params.studentDeletedAt) {
    return { eligible: false, reason: "Deleted student records are ineligible." };
  }

  if (params.hasExistingRecordInBatchDate) {
    return { eligible: true };
  }

  const activeStatusesAllowedForNewMarks = new Set(["ACTIVE"]);
  if (!activeStatusesAllowedForNewMarks.has(params.studentAcademicStatus)) {
    return {
      eligible: false,
      reason: `Student academic status is '${params.studentAcademicStatus}'.`,
    };
  }

  const matchingRow = params.enrollmentHistory.some((row) => {
    if (row.batchId !== params.targetBatchId) return false;
    const fromIso = row.effectiveFrom.toISOString().slice(0, 10);
    if (params.attendanceDateStr < fromIso) return false;

    const toIso = row.effectiveTo
      ? row.effectiveTo.toISOString().slice(0, 10)
      : null;

    if (row.status === "WITHDRAWN" && !toIso) {
      return false;
    }
    if (toIso && params.attendanceDateStr >= toIso) {
      return false;
    }
    if (
      !row.isCurrent &&
      !toIso &&
      (row.status === "TRANSFERRED" || row.status === "WITHDRAWN")
    ) {
      return false;
    }
    return true;
  });

  if (!matchingRow) {
    return {
      eligible: false,
      reason:
        "Student does not hold a valid effective enrollment for this batch on the selected attendance date.",
    };
  }

  return { eligible: true };
}
