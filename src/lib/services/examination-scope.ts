import type { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  buildBranchScopeFilter,
  hasNonPortalPermission,
  hasPortalPermission,
  type AuthContext,
} from "@/lib/auth/scope";
import { NIL_UUID, sanitizeUuidFilter } from "@/lib/validations/ids";
import { isValidCalendarDateString } from "@/lib/validations/stage4b";
import { getTodayIsoInKolkata } from "@/lib/validations/stage4c";
import {
  EXAM_RESULT_STATUSES,
  EXAM_TYPES,
  parseTimeMinutes,
  type ExamRegistrationStatusValue,
  type ExamResultStatusValue,
  type ExamTypeValue,
} from "@/lib/validations/stage4d";

const VALID_EXAM_TYPES = new Set<string>(EXAM_TYPES);
const VALID_RESULT_STATUSES = new Set<string>(EXAM_RESULT_STATUSES);

export interface ExaminationDirectoryFilters {
  search?: string;
  examType?: string;
  branchId?: string;
  academicYearId?: string;
  courseId?: string;
  batchId?: string;
  resultStatus?: string;
  status?: string;
  sortBy?: "startDate" | "createdAt" | "code" | "name";
  sortOrder?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export interface ExaminationActorCapabilities {
  canView: boolean;
  canManage: boolean;
  canRegisterStudents: boolean;
  isPortalOnlyView: boolean;
}

export function resolveExaminationActorCapabilities(
  ctx: Pick<AuthContext, "roles" | "permissions">
): ExaminationActorCapabilities {
  if (ctx.roles.length === 0) {
    return {
      canView: false,
      canManage: false,
      canRegisterStudents: false,
      isPortalOnlyView: false,
    };
  }

  const canStaffView = hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_VIEW);
  const canStudentPortalView = hasPortalPermission(
    ctx,
    "STUDENT",
    PERMISSIONS.EXAMINATIONS_VIEW
  );
  const canParentPortalView = hasPortalPermission(
    ctx,
    "PARENT",
    PERMISSIONS.EXAMINATIONS_VIEW
  );
  const canManage = hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_MANAGE);
  const canRegisterStudents = hasNonPortalPermission(
    ctx,
    PERMISSIONS.EXAMINATIONS_REGISTER_STUDENTS
  );

  const canView = canStaffView || canStudentPortalView || canParentPortalView;
  const isPortalOnlyView = !canStaffView && (canStudentPortalView || canParentPortalView);

  return { canView, canManage, canRegisterStudents, isPortalOnlyView };
}

export function parseExamTypeFilter(
  value: string | null | undefined
): ExamTypeValue | undefined {
  const trimmed = value?.trim().toUpperCase();
  if (!trimmed || trimmed === "ALL") return undefined;
  return VALID_EXAM_TYPES.has(trimmed) ? (trimmed as ExamTypeValue) : undefined;
}

export function parseExamResultStatusFilter(
  value: string | null | undefined
): ExamResultStatusValue | undefined {
  const trimmed = value?.trim().toUpperCase();
  if (!trimmed || trimmed === "ALL") return undefined;
  return VALID_RESULT_STATUSES.has(trimmed)
    ? (trimmed as ExamResultStatusValue)
    : undefined;
}

export function parseExamActiveStatusFilter(
  value: string | null | undefined
): boolean | undefined {
  const trimmed = value?.trim().toUpperCase();
  if (!trimmed || trimmed === "ALL") return undefined;
  if (trimmed === "ACTIVE") return true;
  if (trimmed === "INACTIVE" || trimmed === "ARCHIVED") return false;
  return undefined;
}

export function buildExaminationWhereClause(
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
  filters: ExaminationDirectoryFilters
): Prisma.ExaminationWhereInput {
  const caps = resolveExaminationActorCapabilities(ctx);
  if (!caps.canView) {
    return { instituteId: ctx.instituteId, id: NIL_UUID };
  }

  const safeBranchId = sanitizeUuidFilter(filters.branchId);
  const safeYearId = sanitizeUuidFilter(filters.academicYearId);
  const safeCourseId = sanitizeUuidFilter(filters.courseId);
  const safeBatchId = sanitizeUuidFilter(filters.batchId);
  const safeType = parseExamTypeFilter(filters.examType);
  const safeResultStatus = parseExamResultStatusFilter(filters.resultStatus);
  const safeActive = parseExamActiveStatusFilter(filters.status);

  if (caps.isPortalOnlyView) {
    const portalStudentIds = Array.from(
      new Set([
        ...(ctx.studentId ? [ctx.studentId] : []),
        ...ctx.wardStudentIds,
      ])
    );

    if (portalStudentIds.length === 0) {
      return { instituteId: ctx.instituteId, id: NIL_UUID };
    }

    const where: Prisma.ExaminationWhereInput = {
      instituteId: ctx.instituteId,
      isActive: true,
      resultStatus: "PUBLISHED",
      registrations: {
        some: {
          instituteId: ctx.instituteId,
          studentId: { in: portalStudentIds },
          status: "REGISTERED",
        },
      },
      ...(safeBranchId ? { branchId: safeBranchId } : {}),
      ...(safeYearId ? { academicYearId: safeYearId } : {}),
      ...(safeCourseId ? { courseId: safeCourseId } : {}),
      ...(safeBatchId ? { batchId: safeBatchId } : {}),
      ...(safeType ? { examType: safeType } : {}),
    };

    const q = filters.search?.trim();
    if (q) {
      where.OR = [
        { code: { contains: q, mode: "insensitive" } },
        { name: { contains: q, mode: "insensitive" } },
      ];
    }

    return where;
  }

  const branchScope = buildBranchScopeFilter(ctx, safeBranchId);
  const where: Prisma.ExaminationWhereInput = {
    instituteId: ctx.instituteId,
    ...(branchScope.branchId ? { branchId: branchScope.branchId } : {}),
    ...(safeYearId ? { academicYearId: safeYearId } : {}),
    ...(safeCourseId ? { courseId: safeCourseId } : {}),
    ...(safeBatchId ? { batchId: safeBatchId } : {}),
    ...(safeType ? { examType: safeType } : {}),
    ...(safeResultStatus ? { resultStatus: safeResultStatus } : {}),
    ...(typeof safeActive === "boolean" ? { isActive: safeActive } : {}),
  };

  const q = filters.search?.trim();
  if (q) {
    where.OR = [
      { code: { contains: q, mode: "insensitive" } },
      { name: { contains: q, mode: "insensitive" } },
    ];
  }

  return where;
}

export function isHierarchyLockedAfterActivity(params: {
  resultStatus: ExamResultStatusValue;
  subjectCount: number;
  registrationCount: number;
}): boolean {
  if (
    params.resultStatus !== "DRAFT" &&
    params.resultStatus !== "RETURNED_FOR_CORRECTION"
  ) {
    return true;
  }
  return params.subjectCount > 0 || params.registrationCount > 0;
}

export function evaluateExaminationEditPolicy(params: {
  resultStatus: ExamResultStatusValue;
  subjectCount: number;
  registrationCount: number;
  current: {
    code: string;
    examType: ExamTypeValue;
    branchId: string;
    academicYearId: string;
    courseId: string;
    batchId: string | null;
    startDateIso: string;
    endDateIso: string;
  };
  next: {
    code: string;
    examType: ExamTypeValue;
    branchId: string;
    academicYearId: string;
    courseId: string;
    batchId?: string;
    startDateIso: string;
    endDateIso: string;
  };
}): { allowed: boolean; reason?: string } {
  const { resultStatus, subjectCount, registrationCount, current, next } = params;

  if (resultStatus === "APPROVED" || resultStatus === "PUBLISHED") {
    return {
      allowed: false,
      reason:
        "Approved or published examinations cannot be edited. Only activation status changes are permitted.",
    };
  }

  if (resultStatus === "MARKS_SUBMITTED" || resultStatus === "UNDER_REVIEW") {
    return {
      allowed: false,
      reason:
        "Examinations currently submitted or under review cannot be edited until returned for correction.",
    };
  }

  const hierarchyChanged =
    current.branchId !== next.branchId ||
    current.academicYearId !== next.academicYearId ||
    current.courseId !== next.courseId ||
    (current.batchId ?? undefined) !== next.batchId;

  if (hierarchyChanged && (subjectCount > 0 || registrationCount > 0)) {
    return {
      allowed: false,
      reason:
        "Branch, academic year, course, and batch cannot be changed once subjects or student registrations exist for this examination.",
    };
  }

  return { allowed: true };
}

export function validateSubjectDurationConsistency(params: {
  startTime: string;
  endTime: string;
  durationMinutes: number;
}): { valid: boolean; slotMinutes?: number; reason?: string } {
  const startMin = parseTimeMinutes(params.startTime);
  const endMin = parseTimeMinutes(params.endTime);

  if (startMin === null || endMin === null) {
    return {
      valid: false,
      reason: "Start and end times must be valid 24-hour HH:mm values.",
    };
  }
  if (endMin <= startMin) {
    return {
      valid: false,
      reason: "End time must be strictly later than start time.",
    };
  }

  const slotMinutes = endMin - startMin;
  if (!Number.isInteger(params.durationMinutes) || params.durationMinutes <= 0) {
    return {
      valid: false,
      reason: "Duration must be a positive whole number of minutes.",
    };
  }
  if (params.durationMinutes > slotMinutes) {
    return {
      valid: false,
      slotMinutes,
      reason: `Duration (${params.durationMinutes} min) exceeds available time slot (${slotMinutes} min).`,
    };
  }

  return { valid: true, slotMinutes };
}

export function validateSubjectExamDateWindow(params: {
  subjectExamDateIso: string;
  examinationStartDateIso: string;
  examinationEndDateIso: string;
}): { valid: boolean; reason?: string } {
  const { subjectExamDateIso, examinationStartDateIso, examinationEndDateIso } =
    params;

  if (
    !isValidCalendarDateString(subjectExamDateIso) ||
    !isValidCalendarDateString(examinationStartDateIso) ||
    !isValidCalendarDateString(examinationEndDateIso)
  ) {
    return {
      valid: false,
      reason: "Subject and examination dates must be valid YYYY-MM-DD calendar dates.",
    };
  }

  if (
    subjectExamDateIso < examinationStartDateIso ||
    subjectExamDateIso > examinationEndDateIso
  ) {
    return {
      valid: false,
      reason: `Subject exam date (${subjectExamDateIso}) must fall within the examination schedule window (${examinationStartDateIso} to ${examinationEndDateIso}).`,
    };
  }

  return { valid: true };
}

export interface ScheduledSubjectSlot {
  id: string;
  subjectCode: string;
  subjectName: string;
  examDateIso: string;
  startTime: string;
  endTime: string;
}

/**
 * Detects time overlaps on the same calendar date using half-open `[start, end)` intervals.
 * Back-to-back slots like `09:00-11:00` and `11:00-13:00` do NOT conflict.
 */
export function detectSubjectScheduleOverlaps(params: {
  candidate: {
    subjectId?: string;
    examDateIso: string;
    startTime: string;
    endTime: string;
  };
  existingSubjects: ScheduledSubjectSlot[];
}): {
  hasOverlap: boolean;
  conflictingSubjects: ScheduledSubjectSlot[];
  reason?: string;
} {
  const candStart = parseTimeMinutes(params.candidate.startTime);
  const candEnd = parseTimeMinutes(params.candidate.endTime);

  if (candStart === null || candEnd === null || candEnd <= candStart) {
    return {
      hasOverlap: true,
      conflictingSubjects: [],
      reason: "Candidate subject must have valid HH:mm start and end times with end > start.",
    };
  }

  const conflictingSubjects: ScheduledSubjectSlot[] = [];

  for (const existing of params.existingSubjects) {
    if (params.candidate.subjectId && existing.id === params.candidate.subjectId) {
      continue;
    }
    if (existing.examDateIso !== params.candidate.examDateIso) {
      continue;
    }

    const exStart = parseTimeMinutes(existing.startTime);
    const exEnd = parseTimeMinutes(existing.endTime);
    if (exStart === null || exEnd === null) {
      continue;
    }

    // Half-open [candStart, candEnd) intersects [exStart, exEnd) iff candStart < exEnd && exStart < candEnd
    if (candStart < exEnd && exStart < candEnd) {
      conflictingSubjects.push(existing);
    }
  }

  if (conflictingSubjects.length > 0) {
    const labels = conflictingSubjects
      .map((c) => `${c.subjectCode} (${c.startTime}–${c.endTime})`)
      .join(", ");
    return {
      hasOverlap: true,
      conflictingSubjects,
      reason: `Schedule overlaps on ${params.candidate.examDateIso} with: ${labels}.`,
    };
  }

  return { hasOverlap: false, conflictingSubjects: [] };
}

export function evaluateExamSubjectEditPolicy(params: {
  resultStatus: ExamResultStatusValue;
  operation: "CREATE" | "UPDATE" | "REORDER" | "DELETE";
  existingMarkCount?: number;
  existingCorrectionCount?: number;
  highestRecordedMark?: number | null;
  proposedMaxMarks?: number;
}): { allowed: boolean; reason?: string } {
  const {
    resultStatus,
    operation,
    existingMarkCount = 0,
    existingCorrectionCount = 0,
    highestRecordedMark,
    proposedMaxMarks,
  } = params;

  if (resultStatus !== "DRAFT") {
    return {
      allowed: false,
      reason: `Subjects can only be modified while examination workflow status is 'DRAFT' (current: '${resultStatus}').`,
    };
  }

  if (
    operation === "DELETE" &&
    (existingMarkCount > 0 || existingCorrectionCount > 0)
  ) {
    return {
      allowed: false,
      reason:
        "Subjects with recorded marks or mark-correction history cannot be deleted.",
    };
  }

  if (
    operation === "UPDATE" &&
    typeof highestRecordedMark === "number" &&
    typeof proposedMaxMarks === "number" &&
    proposedMaxMarks < highestRecordedMark
  ) {
    return {
      allowed: false,
      reason: `Maximum marks (${proposedMaxMarks}) cannot be lower than already recorded marks (${highestRecordedMark}).`,
    };
  }

  return { allowed: true };
}

export function validateSubjectReorderIds(params: {
  currentSubjectIds: string[];
  orderedSubjectIds: string[];
}): { valid: boolean; reason?: string } {
  if (params.orderedSubjectIds.length === 0) {
    return { valid: false, reason: "Provide at least one subject to reorder." };
  }

  const orderedSet = new Set(params.orderedSubjectIds);
  if (orderedSet.size !== params.orderedSubjectIds.length) {
    return {
      valid: false,
      reason: "Duplicate subject identifiers are not allowed when reordering.",
    };
  }

  const currentSet = new Set(params.currentSubjectIds);
  if (
    orderedSet.size !== currentSet.size ||
    params.orderedSubjectIds.some((id) => !currentSet.has(id))
  ) {
    return {
      valid: false,
      reason:
        "Reorder list must include every subject belonging to this examination exactly once.",
    };
  }

  return { valid: true };
}

export function evaluateRegistrationDeadline(params: {
  registrationDeadlineIso?: string | null;
  todayIso?: string;
}): { open: boolean; reason?: string } {
  if (!params.registrationDeadlineIso) {
    return { open: true };
  }
  const today = params.todayIso ?? getTodayIsoInKolkata();
  if (today > params.registrationDeadlineIso) {
    return {
      open: false,
      reason: `Registration deadline (${params.registrationDeadlineIso}) has passed.`,
    };
  }
  return { open: true };
}

export interface StudentEnrollmentRecordForExam {
  branchId: string;
  academicYearId: string | null;
  courseId: string | null;
  batchId: string | null;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  isCurrent: boolean;
  status: string;
}

export function evaluateStudentExamRegistrationEligibility(params: {
  actorInstituteId: string;
  actorCanAccessExamBranch: boolean;
  examination: {
    instituteId: string;
    branchId: string;
    academicYearId: string;
    courseId: string;
    batchId: string | null;
    isActive: boolean;
    resultStatus: ExamResultStatusValue;
    startDateIso: string;
    endDateIso: string;
    registrationDeadlineIso?: string | null;
  };
  todayIso?: string;
  student: {
    id: string;
    instituteId: string;
    deletedAt: Date | null;
    academicStatus: string;
  };
  enrollmentHistory: StudentEnrollmentRecordForExam[];
  existingRegistration?: {
    id: string;
    status: ExamRegistrationStatusValue;
  } | null;
}): {
  eligible: boolean;
  mode?: "CREATE" | "REACTIVATE";
  reason?: string;
} {
  const {
    actorInstituteId,
    actorCanAccessExamBranch,
    examination,
    student,
    enrollmentHistory,
    existingRegistration,
  } = params;

  if (examination.instituteId !== actorInstituteId) {
    return { eligible: false, reason: "Examination was not found in your institute." };
  }
  if (!actorCanAccessExamBranch) {
    return {
      eligible: false,
      reason: "Forbidden: you do not have access to this examination's branch.",
    };
  }
  if (!examination.isActive) {
    return {
      eligible: false,
      reason: "Cannot register students for an inactive examination.",
    };
  }
  if (examination.resultStatus !== "DRAFT") {
    return {
      eligible: false,
      reason: `Student registrations can only be modified while examination workflow status is 'DRAFT' (current: '${examination.resultStatus}').`,
    };
  }

  const deadlineCheck = evaluateRegistrationDeadline({
    registrationDeadlineIso: examination.registrationDeadlineIso,
    todayIso: params.todayIso,
  });
  if (!deadlineCheck.open) {
    return { eligible: false, reason: deadlineCheck.reason };
  }

  if (student.instituteId !== examination.instituteId) {
    return {
      eligible: false,
      reason: "Student does not belong to the examination's institute.",
    };
  }
  if (student.deletedAt) {
    return {
      eligible: false,
      reason: "Deleted student records cannot be registered for examinations.",
    };
  }
  if (student.academicStatus !== "ACTIVE") {
    return {
      eligible: false,
      reason: `Student academic status is '${student.academicStatus}'. Only ACTIVE students can register.`,
    };
  }

  if (existingRegistration?.status === "REGISTERED") {
    return {
      eligible: false,
      reason: "Student is already registered for this examination.",
    };
  }

  const hasEligibleEnrollment = enrollmentHistory.some((row) => {
    if (row.branchId !== examination.branchId) return false;
    if (row.academicYearId !== examination.academicYearId) return false;
    if (row.courseId !== examination.courseId) return false;

    if (examination.batchId !== null && row.batchId !== examination.batchId) {
      return false;
    }

    const fromIso = row.effectiveFrom.toISOString().slice(0, 10);
    const toIso = row.effectiveTo
      ? row.effectiveTo.toISOString().slice(0, 10)
      : null;

    if (row.status === "WITHDRAWN" && !toIso) {
      return false;
    }
    if (
      !row.isCurrent &&
      !toIso &&
      (row.status === "TRANSFERRED" || row.status === "WITHDRAWN")
    ) {
      return false;
    }

    if (fromIso > examination.endDateIso) {
      return false;
    }
    // effectiveTo is exclusive (matching attendance eligibility): [effectiveFrom, effectiveTo)
    // must overlap the examination date window [startDateIso, endDateIso]
    if (toIso && examination.startDateIso >= toIso) {
      return false;
    }

    return true;
  });

  if (!hasEligibleEnrollment) {
    return {
      eligible: false,
      reason: examination.batchId
        ? "Student does not hold an eligible active enrollment in this examination's branch, academic year, course, and batch."
        : "Student does not hold an eligible active enrollment in this examination's branch, academic year, and course.",
    };
  }

  return {
    eligible: true,
    mode: existingRegistration?.status === "CANCELLED" ? "REACTIVATE" : "CREATE",
  };
}

export function evaluateRegistrationCancellationPolicy(params: {
  examResultStatus: ExamResultStatusValue;
  existingRegistrationStatus: ExamRegistrationStatusValue;
  hasMarks: boolean;
  hasStudentResults: boolean;
}): { allowed: boolean; reason?: string } {
  if (params.existingRegistrationStatus === "CANCELLED") {
    return { allowed: false, reason: "This registration is already cancelled." };
  }

  if (params.examResultStatus !== "DRAFT") {
    return {
      allowed: false,
      reason: `Registrations can only be cancelled while workflow status is 'DRAFT' (current: '${params.examResultStatus}').`,
    };
  }

  if (params.hasMarks || params.hasStudentResults) {
    return {
      allowed: false,
      reason:
        "Cannot cancel a registration that already has recorded marks or calculated results.",
    };
  }

  return { allowed: true };
}
