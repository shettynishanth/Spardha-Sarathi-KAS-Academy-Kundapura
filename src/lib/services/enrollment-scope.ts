import type { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  buildBranchScopeFilter,
  hasNonPortalPermission,
  type AuthContext,
} from "@/lib/auth/scope";
import { NIL_UUID, sanitizeUuidFilter } from "@/lib/validations/ids";
import {
  ENROLLMENT_HISTORY_STATUSES,
  type EnrollmentHistoryStatusType,
} from "@/lib/validations/stage4b";

const VALID_ENROLLMENT_STATUSES = new Set<string>(ENROLLMENT_HISTORY_STATUSES);

export interface EnrollmentDirectoryFilters {
  search?: string;
  branchId?: string;
  courseId?: string;
  batchId?: string;
  academicYearId?: string;
  status?: string;
  sortBy?: "effectiveFrom" | "createdAt" | "status" | "studentName";
  sortOrder?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export function parseEnrollmentStatusFilter(
  value: string | null | undefined
): EnrollmentHistoryStatusType | undefined {
  const trimmed = value?.trim().toUpperCase();
  if (!trimmed || trimmed === "ALL") return undefined;
  return VALID_ENROLLMENT_STATUSES.has(trimmed)
    ? (trimmed as EnrollmentHistoryStatusType)
    : undefined;
}

export function buildEnrollmentWhereClause(
  ctx: Pick<
    AuthContext,
    "instituteId" | "isGlobalScope" | "allowedBranchIds" | "roles" | "permissions"
  >,
  filters: EnrollmentDirectoryFilters
): Prisma.StudentEnrollmentHistoryWhereInput {
  if (
    ctx.roles.length === 0 ||
    !hasNonPortalPermission(ctx, PERMISSIONS.STUDENTS_VIEW) ||
    !hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_VIEW)
  ) {
    // Fail closed for empty roles or unauthorized/portal roles
    return { id: NIL_UUID };
  }

  const safeBranchId = sanitizeUuidFilter(filters.branchId);
  const scope = buildBranchScopeFilter(ctx, safeBranchId);

  const where: Prisma.StudentEnrollmentHistoryWhereInput = {
    student: {
      instituteId: ctx.instituteId,
      deletedAt: null,
    },
    ...(scope.branchId ? { branchId: scope.branchId } : {}),
  };

  const safeCourseId = sanitizeUuidFilter(filters.courseId);
  if (safeCourseId) {
    where.courseId = safeCourseId;
  }

  const safeBatchId = sanitizeUuidFilter(filters.batchId);
  if (safeBatchId) {
    where.batchId = safeBatchId;
  }

  const safeYearId = sanitizeUuidFilter(filters.academicYearId);
  if (safeYearId) {
    where.academicYearId = safeYearId;
  }

  const status = parseEnrollmentStatusFilter(filters.status);
  if (status) {
    where.status = status;
  }

  const q = filters.search?.trim();
  if (q) {
    where.OR = [
      { student: { admissionNumber: { contains: q, mode: "insensitive" } } },
      { student: { user: { fullName: { contains: q, mode: "insensitive" } } } },
      { batch: { code: { contains: q, mode: "insensitive" } } },
      { batch: { name: { contains: q, mode: "insensitive" } } },
      { course: { title: { contains: q, mode: "insensitive" } } },
    ];
  }

  return where;
}

export function evaluateStudentEnrollmentEligibility(params: {
  studentDeletedAt: Date | null;
  studentAcademicStatus: string;
  currentBatchId: string | null;
  targetBatchId: string;
  hasActiveCurrentRecordInTarget: boolean;
}): { eligible: boolean; reason?: string } {
  if (params.studentDeletedAt) {
    return { eligible: false, reason: "Deleted student records cannot be enrolled." };
  }

  if (params.studentAcademicStatus !== "ACTIVE") {
    return {
      eligible: false,
      reason: `Student status is '${params.studentAcademicStatus}'. Only ACTIVE students can be enrolled into a batch.`,
    };
  }

  if (
    params.currentBatchId === params.targetBatchId ||
    params.hasActiveCurrentRecordInTarget
  ) {
    return {
      eligible: false,
      reason: "Student already holds an active enrollment in this batch.",
    };
  }

  if (params.currentBatchId !== null) {
    return {
      eligible: false,
      reason:
        "Student is already enrolled in another active batch. Use Batch Transfer or Withdraw first.",
    };
  }

  return { eligible: true };
}

export function evaluateBatchCapacityForEnrollment(params: {
  activeEnrolledCount: number;
  maxCapacity: number;
}): { available: boolean; availableSeats: number; reason?: string } {
  const availableSeats = Math.max(
    0,
    params.maxCapacity - params.activeEnrolledCount
  );
  if (params.activeEnrolledCount >= params.maxCapacity) {
    return {
      available: false,
      availableSeats: 0,
      reason: `Batch is at full capacity (${params.activeEnrolledCount} / ${params.maxCapacity} seats).`,
    };
  }
  return { available: true, availableSeats };
}

export function evaluateEnrollmentEffectiveDate(params: {
  effectiveDateStr: string;
  minAllowedDateStr?: string | null;
  maxAllowedDateStr?: string | null;
}): { valid: boolean; reason?: string } {
  if (params.minAllowedDateStr && params.effectiveDateStr < params.minAllowedDateStr) {
    return {
      valid: false,
      reason: `Effective date (${params.effectiveDateStr}) cannot be earlier than ${params.minAllowedDateStr}.`,
    };
  }
  if (params.maxAllowedDateStr && params.effectiveDateStr > params.maxAllowedDateStr) {
    return {
      valid: false,
      reason: `Effective date (${params.effectiveDateStr}) cannot exceed academic session end date (${params.maxAllowedDateStr}).`,
    };
  }
  return { valid: true };
}

export function evaluateBatchTransferEligibility(params: {
  studentDeletedAt: Date | null;
  studentAcademicStatus: string;
  currentBatchId: string | null;
  destinationBatchId: string;
  currentEffectiveFromStr?: string | null;
  transferDateStr: string;
}): { allowed: boolean; reason?: string } {
  if (params.studentDeletedAt) {
    return { allowed: false, reason: "Deleted student records cannot be transferred." };
  }
  if (params.studentAcademicStatus !== "ACTIVE") {
    return {
      allowed: false,
      reason: `Cannot transfer student while academic status is '${params.studentAcademicStatus}'.`,
    };
  }
  if (!params.currentBatchId) {
    return {
      allowed: false,
      reason: "Student has no active batch enrollment to transfer from. Enroll the student first.",
    };
  }
  if (params.currentBatchId === params.destinationBatchId) {
    return {
      allowed: false,
      reason: "Destination batch cannot be the same as the current batch.",
    };
  }
  if (
    params.currentEffectiveFromStr &&
    params.transferDateStr < params.currentEffectiveFromStr
  ) {
    return {
      allowed: false,
      reason: `Transfer date (${params.transferDateStr}) cannot be earlier than the current enrollment start date (${params.currentEffectiveFromStr}).`,
    };
  }
  return { allowed: true };
}

export function evaluateWithdrawalEligibility(params: {
  studentDeletedAt: Date | null;
  currentBatchId: string | null;
  hasActiveEnrollmentRow: boolean;
  currentEnrollmentStatus?: string | null;
  currentEffectiveFromStr?: string | null;
  withdrawalDateStr: string;
}): { allowed: boolean; reason?: string } {
  if (params.studentDeletedAt) {
    return { allowed: false, reason: "Student record was not found." };
  }
  if (params.currentEnrollmentStatus === "WITHDRAWN") {
    return {
      allowed: false,
      reason: "This enrollment has already been withdrawn.",
    };
  }
  if (!params.currentBatchId && !params.hasActiveEnrollmentRow) {
    return {
      allowed: false,
      reason: "Student does not have an active batch enrollment to withdraw.",
    };
  }
  if (
    params.currentEffectiveFromStr &&
    params.withdrawalDateStr < params.currentEffectiveFromStr
  ) {
    return {
      allowed: false,
      reason: `Withdrawal date (${params.withdrawalDateStr}) cannot be earlier than enrollment start date (${params.currentEffectiveFromStr}).`,
    };
  }
  return { allowed: true };
}

export function formatEnrollmentRef(effectiveFromIso: string, id: string): string {
  const year = effectiveFromIso.slice(0, 4) || "ENR";
  return `ENR-${year}-${id.slice(0, 6).toUpperCase()}`;
}
