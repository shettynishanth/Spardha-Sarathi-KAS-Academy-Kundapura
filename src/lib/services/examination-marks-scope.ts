import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  hasNonPortalPermission,
  hasPortalPermission,
  type AuthContext,
} from "@/lib/auth/scope";
import type {
  ExamRegistrationStatusValue,
  ExamResultStatusValue,
} from "@/lib/validations/stage4d";
import {
  validateMarksAgainstSubjectMax,
  type ExamMarkStatusValue,
} from "@/lib/validations/stage4d-phase5";

export interface ExamMarksActorCapabilities {
  hasAnyRole: boolean;
  canViewMarks: boolean;
  canEnterMarks: boolean;
  canCorrectMarks: boolean;
  canReviewMarks: boolean;
  canApproveResults: boolean;
  canPublishResults: boolean;
  isPortalOnlyView: boolean;
  requiresFacultyAssignmentFilter: boolean;
}

/**
 * Resolves exact RBAC capabilities for Stage 4D Phase 5 (Marks Entry & Evaluation).
 * - Uses `hasNonPortalPermission()` so portal roles (STUDENT / PARENT) never gain
 *   staff marks-entry, correction, review, approval, or publication capabilities.
 * - Fails closed when `roles` is empty.
 */
export function resolveExamMarksActorCapabilities(
  ctx: Pick<AuthContext, "roles" | "permissions" | "isGlobalScope">
): ExamMarksActorCapabilities {
  if (ctx.roles.length === 0) {
    return {
      hasAnyRole: false,
      canViewMarks: false,
      canEnterMarks: false,
      canCorrectMarks: false,
      canReviewMarks: false,
      canApproveResults: false,
      canPublishResults: false,
      isPortalOnlyView: false,
      requiresFacultyAssignmentFilter: false,
    };
  }

  const canViewMarks = hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_VIEW);
  const canEnterMarks = hasNonPortalPermission(
    ctx,
    PERMISSIONS.EXAMINATIONS_MARKS_ENTRY
  );
  const canCorrectMarks = hasNonPortalPermission(
    ctx,
    PERMISSIONS.EXAMINATIONS_MARKS_CORRECT
  );
  const canReviewMarks = hasNonPortalPermission(
    ctx,
    PERMISSIONS.EXAMINATIONS_RESULTS_REVIEW
  );
  const canApproveResults = hasNonPortalPermission(
    ctx,
    PERMISSIONS.EXAMINATIONS_RESULTS_APPROVE
  );
  const canPublishResults = hasNonPortalPermission(
    ctx,
    PERMISSIONS.EXAMINATIONS_RESULTS_PUBLISH
  );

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
  const isPortalOnlyView =
    !canViewMarks && (canStudentPortalView || canParentPortalView);

  const hasAdministrativeRole = ctx.roles.some(
    (r) =>
      r === "SUPER_ADMIN" ||
      r === "INSTITUTE_ADMIN" ||
      r === "PRINCIPAL" ||
      r === "BRANCH_MANAGER"
  );

  const requiresFacultyAssignmentFilter =
    ctx.roles.includes("FACULTY") &&
    !ctx.isGlobalScope &&
    !hasAdministrativeRole &&
    !canCorrectMarks &&
    !canReviewMarks;

  return {
    hasAnyRole: true,
    canViewMarks,
    canEnterMarks,
    canCorrectMarks,
    canReviewMarks,
    canApproveResults,
    canPublishResults,
    isPortalOnlyView,
    requiresFacultyAssignmentFilter,
  };
}

export interface FacultyBatchAssignmentForExam {
  batchId: string;
  branchId: string;
  academicYearId: string;
  courseId: string;
  subject: string | null;
}

/**
 * Matches optional `FacultyBatchAssignment.subject` against `ExamSubject` code or name.
 * A `null` assignment grants unrestricted subject access within that assigned batch.
 */
export function doesFacultySubjectMatch(
  assignedSubject: string | null,
  examSubject: { subjectCode: string; subjectName: string }
): boolean {
  if (assignedSubject === null) {
    return true;
  }
  const normalized = assignedSubject.trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  return (
    normalized === examSubject.subjectCode.trim().toLowerCase() ||
    normalized === examSubject.subjectName.trim().toLowerCase()
  );
}

export function evaluateFacultyExamSubjectAccess(params: {
  actorInstituteId: string;
  actorFacultyId: string | null;
  actorCanAccessExamBranch: boolean;
  capabilities: Pick<
    ExamMarksActorCapabilities,
    "canViewMarks" | "canEnterMarks" | "requiresFacultyAssignmentFilter"
  >;
  examination: {
    instituteId: string;
    branchId: string;
    academicYearId: string;
    courseId: string;
    batchId: string | null;
  };
  examSubject: {
    subjectCode: string;
    subjectName: string;
  };
  facultyAssignments: FacultyBatchAssignmentForExam[];
}): {
  allowed: boolean;
  restrictedBatchIds: string[] | null;
  reason?: string;
} {
  const {
    actorInstituteId,
    actorFacultyId,
    actorCanAccessExamBranch,
    capabilities,
    examination,
    examSubject,
    facultyAssignments,
  } = params;

  if (examination.instituteId !== actorInstituteId) {
    return {
      allowed: false,
      restrictedBatchIds: null,
      reason: "Examination was not found in your institute.",
    };
  }

  if (!capabilities.canViewMarks && !capabilities.canEnterMarks) {
    return {
      allowed: false,
      restrictedBatchIds: null,
      reason: "Forbidden: missing non-portal examination viewing permission.",
    };
  }

  if (!actorCanAccessExamBranch) {
    return {
      allowed: false,
      restrictedBatchIds: null,
      reason: "Forbidden: you do not have access to this examination's branch.",
    };
  }

  if (!capabilities.requiresFacultyAssignmentFilter) {
    return { allowed: true, restrictedBatchIds: null };
  }

  if (!actorFacultyId) {
    return {
      allowed: false,
      restrictedBatchIds: null,
      reason: "Forbidden: faculty profile is required for batch-scoped marks access.",
    };
  }

  const hierarchyMatched = facultyAssignments.filter((a) => {
    if (a.branchId !== examination.branchId) return false;
    if (a.academicYearId !== examination.academicYearId) return false;
    if (a.courseId !== examination.courseId) return false;
    if (examination.batchId !== null && a.batchId !== examination.batchId) {
      return false;
    }
    return true;
  });

  if (hierarchyMatched.length === 0) {
    return {
      allowed: false,
      restrictedBatchIds: null,
      reason: examination.batchId
        ? "Forbidden: you are not assigned to this examination's batch."
        : "Forbidden: you are not assigned to any batch for this course-wide examination.",
    };
  }

  const subjectMatched = hierarchyMatched.filter((a) =>
    doesFacultySubjectMatch(a.subject, examSubject)
  );

  if (subjectMatched.length === 0) {
    return {
      allowed: false,
      restrictedBatchIds: null,
      reason: `Forbidden: your faculty subject assignment does not cover '${examSubject.subjectCode}'.`,
    };
  }

  const restrictedBatchIds =
    examination.batchId !== null
      ? [examination.batchId]
      : Array.from(new Set(subjectMatched.map((a) => a.batchId)));

  return {
    allowed: true,
    restrictedBatchIds,
  };
}

export function canFacultyAccessRegisteredStudentInExam(params: {
  restrictedBatchIds: string[] | null;
  examBatchId: string | null;
  studentEligibleBatchIds: string[];
}): boolean {
  const { restrictedBatchIds, examBatchId, studentEligibleBatchIds } = params;
  if (restrictedBatchIds === null) {
    return true;
  }
  if (examBatchId !== null) {
    return (
      restrictedBatchIds.includes(examBatchId) &&
      studentEligibleBatchIds.includes(examBatchId)
    );
  }
  return studentEligibleBatchIds.some((bId) => restrictedBatchIds.includes(bId));
}

export function evaluateExamMarkEditPolicy(params: {
  resultStatus: ExamResultStatusValue;
  operation: "DRAFT_SAVE" | "SUBJECT_SUBMIT" | "CORRECT";
  capabilities: Pick<
    ExamMarksActorCapabilities,
    "canEnterMarks" | "canCorrectMarks"
  >;
  subjectMaxMarks?: number;
  candidateMark?: {
    status: ExamMarkStatusValue;
    marksObtained: number | null;
    existingIsDraft?: boolean | null;
  };
  correctionReason?: string;
}): {
  allowed: boolean;
  requiresImmutableHistory: boolean;
  reason?: string;
} {
  const {
    resultStatus,
    operation,
    capabilities,
    subjectMaxMarks,
    candidateMark,
    correctionReason,
  } = params;

  if (resultStatus === "APPROVED" || resultStatus === "PUBLISHED") {
    return {
      allowed: false,
      requiresImmutableHistory: false,
      reason: `All mark entries and corrections are locked once the examination is '${resultStatus}'.`,
    };
  }

  if (operation === "DRAFT_SAVE") {
    if (!capabilities.canEnterMarks) {
      return {
        allowed: false,
        requiresImmutableHistory: false,
        reason: "Forbidden: missing non-portal 'examinations:marks_entry' permission.",
      };
    }

    if (resultStatus !== "DRAFT") {
      return {
        allowed: false,
        requiresImmutableHistory: false,
        reason: `Draft mark edits are only allowed in 'DRAFT' examination status (current: '${resultStatus}').`,
      };
    }

    if (candidateMark?.existingIsDraft === false) {
      return {
        allowed: false,
        requiresImmutableHistory: false,
        reason:
          "Submitted subject marks cannot be modified via draft save; an authorized correction with reason is required.",
      };
    }

    if (candidateMark) {
      const valueCheck = validateCandidateMarkValue(
        candidateMark,
        subjectMaxMarks,
        { requireNonNullEvaluated: false }
      );
      if (!valueCheck.valid) {
        return {
          allowed: false,
          requiresImmutableHistory: false,
          reason: valueCheck.reason,
        };
      }
    }

    return { allowed: true, requiresImmutableHistory: false };
  }

  if (operation === "SUBJECT_SUBMIT") {
    if (!capabilities.canEnterMarks) {
      return {
        allowed: false,
        requiresImmutableHistory: false,
        reason: "Forbidden: missing non-portal 'examinations:marks_entry' permission.",
      };
    }

    if (resultStatus !== "DRAFT" && resultStatus !== "RETURNED_FOR_CORRECTION") {
      return {
        allowed: false,
        requiresImmutableHistory: false,
        reason: `Subject marks cannot be submitted while examination status is '${resultStatus}'.`,
      };
    }

    if (candidateMark) {
      const valueCheck = validateCandidateMarkValue(
        candidateMark,
        subjectMaxMarks,
        { requireNonNullEvaluated: true }
      );
      if (!valueCheck.valid) {
        return {
          allowed: false,
          requiresImmutableHistory: false,
          reason: valueCheck.reason,
        };
      }
    }

    return { allowed: true, requiresImmutableHistory: false };
  }

  // operation === "CORRECT"
  if (!capabilities.canCorrectMarks) {
    return {
      allowed: false,
      requiresImmutableHistory: true,
      reason:
        "Forbidden: missing non-portal 'examinations:marks_correct' permission for post-submission mark correction.",
    };
  }

  if (resultStatus === "DRAFT" && candidateMark?.existingIsDraft !== false) {
    return {
      allowed: false,
      requiresImmutableHistory: false,
      reason:
        "Unsubmitted draft marks in DRAFT status should be updated through normal draft entry rather than correction history.",
    };
  }

  const trimmedReason = correctionReason?.trim() ?? "";
  if (trimmedReason.length < 3 || trimmedReason.length > 300) {
    return {
      allowed: false,
      requiresImmutableHistory: true,
      reason:
        "A correction reason between 3 and 300 characters is mandatory for mark corrections.",
    };
  }

  if (candidateMark) {
    const valueCheck = validateCandidateMarkValue(
      candidateMark,
      subjectMaxMarks,
      { requireNonNullEvaluated: true }
    );
    if (!valueCheck.valid) {
      return {
        allowed: false,
        requiresImmutableHistory: true,
        reason: valueCheck.reason,
      };
    }
  }

  return { allowed: true, requiresImmutableHistory: true };
}

function validateCandidateMarkValue(
  mark: {
    status: ExamMarkStatusValue;
    marksObtained: number | null;
  },
  subjectMaxMarks: number | undefined,
  options: { requireNonNullEvaluated: boolean }
): { valid: boolean; reason?: string } {
  if (
    (mark.status === "ABSENT" || mark.status === "EXEMPT") &&
    mark.marksObtained !== null
  ) {
    return {
      valid: false,
      reason: `${mark.status} marks must not include a numeric score (marksObtained must be null).`,
    };
  }

  if (
    options.requireNonNullEvaluated &&
    mark.status === "EVALUATED" &&
    mark.marksObtained === null
  ) {
    return {
      valid: false,
      reason: "Evaluated submitted marks require a numeric score (0 or higher).",
    };
  }

  if (mark.marksObtained !== null && typeof subjectMaxMarks === "number") {
    return validateMarksAgainstSubjectMax(mark.marksObtained, subjectMaxMarks);
  }

  return { valid: true };
}

export type SubjectMarksProgressStatus =
  | "NOT_STARTED"
  | "DRAFT_IN_PROGRESS"
  | "READY_TO_SUBMIT"
  | "SUBMITTED";

export interface SubjectMarksReadinessResult {
  progressStatus: SubjectMarksProgressStatus;
  registeredCount: number;
  recordedCount: number;
  evaluatedCount: number;
  absentCount: number;
  exemptCount: number;
  draftCount: number;
  submittedCount: number;
  missingCount: number;
  missingRegistrationIds: string[];
  isComplete: boolean;
  canSubmitSubject: boolean;
  reason?: string;
}

/**
 * Evaluates subject-level marks completion and submission readiness strictly across
 * `REGISTERED` examination candidates (ignoring `CANCELLED` registrations).
 * Missing `ExamMark` rows and `EVALUATED` rows with `marksObtained === null` count as missing,
 * whereas `EVALUATED` with `0` marks, `ABSENT`, and `EXEMPT` count as complete.
 */
export function evaluateSubjectMarksReadiness(params: {
  registrations: Array<{
    id: string;
    studentId: string;
    status: ExamRegistrationStatusValue;
  }>;
  marks: Array<{
    registrationId: string;
    studentId: string;
    status: ExamMarkStatusValue;
    marksObtained: number | null;
    isDraft: boolean;
  }>;
}): SubjectMarksReadinessResult {
  const activeRegistrations = params.registrations.filter(
    (r) => r.status === "REGISTERED"
  );

  if (activeRegistrations.length === 0) {
    return {
      progressStatus: "NOT_STARTED",
      registeredCount: 0,
      recordedCount: 0,
      evaluatedCount: 0,
      absentCount: 0,
      exemptCount: 0,
      draftCount: 0,
      submittedCount: 0,
      missingCount: 0,
      missingRegistrationIds: [],
      isComplete: false,
      canSubmitSubject: false,
      reason: "Cannot submit marks for a subject with zero active registered students.",
    };
  }

  const markByRegId = new Map(
    params.marks.map((m) => [m.registrationId, m])
  );

  let recordedCount = 0;
  let evaluatedCount = 0;
  let absentCount = 0;
  let exemptCount = 0;
  let draftCount = 0;
  let submittedCount = 0;
  let missingCount = 0;
  const missingRegistrationIds: string[] = [];

  for (const reg of activeRegistrations) {
    const mark = markByRegId.get(reg.id);
    if (!mark) {
      missingCount += 1;
      missingRegistrationIds.push(reg.id);
      continue;
    }

    recordedCount += 1;
    if (mark.isDraft) draftCount += 1;
    else submittedCount += 1;

    if (mark.status === "EVALUATED") {
      if (mark.marksObtained === null) {
        missingCount += 1;
        missingRegistrationIds.push(reg.id);
      } else {
        evaluatedCount += 1;
      }
    } else if (mark.status === "ABSENT") {
      if (mark.marksObtained !== null) {
        missingCount += 1;
        missingRegistrationIds.push(reg.id);
      } else {
        absentCount += 1;
      }
    } else if (mark.status === "EXEMPT") {
      if (mark.marksObtained !== null) {
        missingCount += 1;
        missingRegistrationIds.push(reg.id);
      } else {
        exemptCount += 1;
      }
    }
  }

  const registeredCount = activeRegistrations.length;
  const isComplete = missingCount === 0;

  let progressStatus: SubjectMarksProgressStatus;
  if (recordedCount === 0) {
    progressStatus = "NOT_STARTED";
  } else if (!isComplete) {
    progressStatus = "DRAFT_IN_PROGRESS";
  } else if (submittedCount === registeredCount) {
    progressStatus = "SUBMITTED";
  } else {
    progressStatus = "READY_TO_SUBMIT";
  }

  const canSubmitSubject = isComplete && progressStatus !== "SUBMITTED";

  return {
    progressStatus,
    registeredCount,
    recordedCount,
    evaluatedCount,
    absentCount,
    exemptCount,
    draftCount,
    submittedCount,
    missingCount,
    missingRegistrationIds,
    isComplete,
    canSubmitSubject,
    ...(missingCount > 0
      ? {
          reason: `${missingCount} registered student(s) still have missing or incomplete marks.`,
        }
      : {}),
  };
}

export function evaluateExaminationMarksSubmissionReadiness(params: {
  resultStatus: ExamResultStatusValue;
  isActive: boolean;
  capabilities: Pick<
    ExamMarksActorCapabilities,
    "canEnterMarks" | "requiresFacultyAssignmentFilter"
  >;
  subjects: Array<{
    subjectId: string;
    subjectCode: string;
    readiness: SubjectMarksReadinessResult;
  }>;
  hasUnassignedBatchOutstandingMarks?: boolean;
}): { allowed: boolean; targetStatus: "MARKS_SUBMITTED"; reason?: string } {
  const {
    resultStatus,
    isActive,
    capabilities,
    subjects,
    hasUnassignedBatchOutstandingMarks = false,
  } = params;

  if (!capabilities.canEnterMarks) {
    return {
      allowed: false,
      targetStatus: "MARKS_SUBMITTED",
      reason: "Forbidden: missing non-portal 'examinations:marks_entry' permission.",
    };
  }

  if (!isActive) {
    return {
      allowed: false,
      targetStatus: "MARKS_SUBMITTED",
      reason: "Cannot submit marks for an inactive examination.",
    };
  }

  if (resultStatus !== "DRAFT" && resultStatus !== "RETURNED_FOR_CORRECTION") {
    return {
      allowed: false,
      targetStatus: "MARKS_SUBMITTED",
      reason: `Examination marks can only be submitted from 'DRAFT' or 'RETURNED_FOR_CORRECTION' status (current: '${resultStatus}').`,
    };
  }

  if (subjects.length === 0) {
    return {
      allowed: false,
      targetStatus: "MARKS_SUBMITTED",
      reason: "Configure at least one subject before submitting examination marks.",
    };
  }

  if (
    capabilities.requiresFacultyAssignmentFilter &&
    hasUnassignedBatchOutstandingMarks
  ) {
    return {
      allowed: false,
      targetStatus: "MARKS_SUBMITTED",
      reason:
        "Faculty cannot submit examination-level marks while unassigned batches still have unsubmitted or incomplete marks.",
    };
  }

  const incomplete = subjects.filter(
    (s) => s.readiness.registeredCount === 0 || !s.readiness.isComplete
  );
  if (incomplete.length > 0) {
    const codes = incomplete.map((s) => s.subjectCode).join(", ");
    return {
      allowed: false,
      targetStatus: "MARKS_SUBMITTED",
      reason: `Subjects still have missing marks or zero registered students: ${codes}.`,
    };
  }

  const unsubmitted = subjects.filter(
    (s) => s.readiness.progressStatus !== "SUBMITTED"
  );
  if (unsubmitted.length > 0) {
    const codes = unsubmitted.map((s) => s.subjectCode).join(", ");
    return {
      allowed: false,
      targetStatus: "MARKS_SUBMITTED",
      reason: `All subjects must be submitted before submitting the examination (pending: ${codes}).`,
    };
  }

  return { allowed: true, targetStatus: "MARKS_SUBMITTED" };
}

export function evaluateStartMarksReviewPolicy(params: {
  resultStatus: ExamResultStatusValue;
  capabilities: Pick<ExamMarksActorCapabilities, "canReviewMarks">;
}): { allowed: boolean; targetStatus: "UNDER_REVIEW"; reason?: string } {
  if (!params.capabilities.canReviewMarks) {
    return {
      allowed: false,
      targetStatus: "UNDER_REVIEW",
      reason:
        "Forbidden: missing non-portal 'examinations:results_review' permission.",
    };
  }

  if (params.resultStatus !== "MARKS_SUBMITTED") {
    return {
      allowed: false,
      targetStatus: "UNDER_REVIEW",
      reason: `Review can only start from 'MARKS_SUBMITTED' status (current: '${params.resultStatus}').`,
    };
  }

  return { allowed: true, targetStatus: "UNDER_REVIEW" };
}

export function evaluateReturnForCorrectionPolicy(params: {
  resultStatus: ExamResultStatusValue;
  capabilities: Pick<ExamMarksActorCapabilities, "canReviewMarks">;
  reason?: string;
}): {
  allowed: boolean;
  targetStatus: "RETURNED_FOR_CORRECTION";
  reason?: string;
} {
  if (!params.capabilities.canReviewMarks) {
    return {
      allowed: false,
      targetStatus: "RETURNED_FOR_CORRECTION",
      reason:
        "Forbidden: missing non-portal 'examinations:results_review' permission.",
    };
  }

  if (
    params.resultStatus !== "MARKS_SUBMITTED" &&
    params.resultStatus !== "UNDER_REVIEW"
  ) {
    return {
      allowed: false,
      targetStatus: "RETURNED_FOR_CORRECTION",
      reason: `Marks can only be returned for correction from 'MARKS_SUBMITTED' or 'UNDER_REVIEW' status (current: '${params.resultStatus}').`,
    };
  }

  const trimmed = params.reason?.trim() ?? "";
  if (trimmed.length < 3 || trimmed.length > 300) {
    return {
      allowed: false,
      targetStatus: "RETURNED_FOR_CORRECTION",
      reason:
        "A return-for-correction reason between 3 and 300 characters is mandatory.",
    };
  }

  return { allowed: true, targetStatus: "RETURNED_FOR_CORRECTION" };
}

export function evaluateResubmitReturnedMarksPolicy(params: {
  resultStatus: ExamResultStatusValue;
  isActive: boolean;
  capabilities: Pick<
    ExamMarksActorCapabilities,
    "canEnterMarks" | "canCorrectMarks" | "requiresFacultyAssignmentFilter"
  >;
  subjects: Array<{
    subjectId: string;
    subjectCode: string;
    readiness: SubjectMarksReadinessResult;
  }>;
  hasUnassignedBatchOutstandingMarks?: boolean;
}): { allowed: boolean; targetStatus: "MARKS_SUBMITTED"; reason?: string } {
  if (params.resultStatus !== "RETURNED_FOR_CORRECTION") {
    return {
      allowed: false,
      targetStatus: "MARKS_SUBMITTED",
      reason: `Resubmission is only valid from 'RETURNED_FOR_CORRECTION' status (current: '${params.resultStatus}').`,
    };
  }

  const canEnterOrCorrect =
    params.capabilities.canEnterMarks || params.capabilities.canCorrectMarks;
  if (!canEnterOrCorrect) {
    return {
      allowed: false,
      targetStatus: "MARKS_SUBMITTED",
      reason:
        "Forbidden: missing non-portal marks entry or correction permission to resubmit returned marks.",
    };
  }

  return evaluateExaminationMarksSubmissionReadiness({
    resultStatus: params.resultStatus,
    isActive: params.isActive,
    capabilities: {
      canEnterMarks: true,
      requiresFacultyAssignmentFilter:
        params.capabilities.requiresFacultyAssignmentFilter,
    },
    subjects: params.subjects,
    hasUnassignedBatchOutstandingMarks:
      params.hasUnassignedBatchOutstandingMarks,
  });
}

/**
 * Enforces optimistic concurrency using `ExamMark.updatedAt` version tokens.
 * - New record (`existingUpdatedAt === null`): rejects if caller supplied a non-null `expectedUpdatedAt`.
 * - Existing record (`existingUpdatedAt !== null`): requires an exact millisecond match with `expectedUpdatedAt`.
 */
export function evaluateOptimisticMarkVersion(params: {
  existingUpdatedAt: Date | null;
  expectedUpdatedAt: string | null | undefined;
}): { valid: boolean; reason?: string } {
  const { existingUpdatedAt, expectedUpdatedAt } = params;

  if (existingUpdatedAt === null) {
    if (expectedUpdatedAt) {
      return {
        valid: false,
        reason:
          "Expected existing mark record was not found. Refresh the marks roster and try again.",
      };
    }
    return { valid: true };
  }

  if (!expectedUpdatedAt) {
    return {
      valid: false,
      reason:
        "This student's mark was already saved by another user. Refresh to load the latest version before editing.",
    };
  }

  const parsedExpectedMs = new Date(expectedUpdatedAt).getTime();
  if (
    !Number.isFinite(parsedExpectedMs) ||
    parsedExpectedMs !== existingUpdatedAt.getTime()
  ) {
    return {
      valid: false,
      reason:
        "Mark record was modified concurrently by another user. Refresh to load the latest version before saving.",
    };
  }

  return { valid: true };
}
