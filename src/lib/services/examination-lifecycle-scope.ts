import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  hasNonPortalPermission,
  hasPortalPermission,
  type AuthContext,
} from "@/lib/auth/scope";
import type { ExamResultStatusValue } from "@/lib/validations/stage4d";
import type { ExamResultCalculationState } from "@/lib/validations/stage4d-phase5-results";

export interface ExamLifecycleActorCapabilities {
  hasAnyRole: boolean;
  canApproveResults: boolean;
  canPublishResults: boolean;
  isPortalOnlyView: boolean;
}

/**
 * Resolves RBAC capabilities for Stage 4D Phase 6 (Result Approval, Rejection, Publication & Reopening).
 * - Uses `hasNonPortalPermission()` strictly:
 *   - Granted to: SUPER_ADMIN, INSTITUTE_ADMIN, PRINCIPAL
 *   - Denied to: BRANCH_MANAGER (lacks results_approve & results_publish), FACULTY, ACCOUNTANT, ADMISSION_STAFF, STUDENT, PARENT
 */
export function resolveExamLifecycleCapabilities(
  ctx: Pick<AuthContext, "roles" | "permissions">
): ExamLifecycleActorCapabilities {
  if (ctx.roles.length === 0) {
    return {
      hasAnyRole: false,
      canApproveResults: false,
      canPublishResults: false,
      isPortalOnlyView: false,
    };
  }

  const canApproveResults = hasNonPortalPermission(
    ctx,
    PERMISSIONS.EXAMINATIONS_RESULTS_APPROVE
  );
  const canPublishResults = hasNonPortalPermission(
    ctx,
    PERMISSIONS.EXAMINATIONS_RESULTS_PUBLISH
  );
  const canStaffView = hasNonPortalPermission(
    ctx,
    PERMISSIONS.EXAMINATIONS_VIEW
  );
  const canPortalView =
    hasPortalPermission(ctx, "STUDENT", PERMISSIONS.EXAMINATIONS_VIEW) ||
    hasPortalPermission(ctx, "PARENT", PERMISSIONS.EXAMINATIONS_VIEW);

  return {
    hasAnyRole: true,
    canApproveResults,
    canPublishResults,
    isPortalOnlyView: !canStaffView && canPortalView,
  };
}

export interface SeparationOfDutiesEvidence {
  examinationSubmittedById: string | null;
  markParticipations: Array<{
    enteredById: string;
    submittedById: string | null;
    lastCorrectedById: string | null;
  }>;
  historicalCorrectionActorIds?: string[];
}

export interface SeparationOfDutiesEvaluation {
  allowed: boolean;
  participatedRoles: string[];
  reason?: string;
}

/**
 * Enforces strict non-self-approval based on mark participation across ALL actors
 * (including SUPER_ADMIN and INSTITUTE_ADMIN — zero exemptions).
 *
 * Blocks if `actorUserId` matches:
 * - `Examination.submittedById`
 * - Any `ExamMark.enteredById`, `ExamMark.submittedById`, or `ExamMark.lastCorrectedById`
 * - Any `ExamMarkCorrectionHistory.correctedById` for the examination
 *
 * Deliberately does NOT block `Examination.reviewedById`, allowing an eligible Principal
 * to run Start Review -> Calculate Results -> Approve Results if they never entered,
 * submitted, or corrected marks.
 */
export function evaluateApprovalSeparationOfDuties(params: {
  actorUserId: string;
  evidence: SeparationOfDutiesEvidence;
}): SeparationOfDutiesEvaluation {
  const { actorUserId, evidence } = params;
  const participatedRoles = new Set<string>();

  if (evidence.examinationSubmittedById === actorUserId) {
    participatedRoles.add("examination marks submitter");
  }

  for (const mark of evidence.markParticipations) {
    if (mark.enteredById === actorUserId) {
      participatedRoles.add("mark entry contributor");
    }
    if (mark.submittedById === actorUserId) {
      participatedRoles.add("subject mark submitter");
    }
    if (mark.lastCorrectedById === actorUserId) {
      participatedRoles.add("mark corrector");
    }
  }

  for (const corrUserId of evidence.historicalCorrectionActorIds ?? []) {
    if (corrUserId === actorUserId) {
      participatedRoles.add("mark corrector");
    }
  }

  if (participatedRoles.size > 0) {
    const rolesList = Array.from(participatedRoles).join(", ");
    return {
      allowed: false,
      participatedRoles: Array.from(participatedRoles),
      reason: `Separation of duties: you cannot approve results for an examination where you participated as ${rolesList}. Another authorized approver must sign off.`,
    };
  }

  return {
    allowed: true,
    participatedRoles: [],
  };
}

export interface LifecycleMetadataSnapshot {
  submittedById: string | null;
  submittedAt: Date | null;
  reviewedById: string | null;
  reviewedAt: Date | null;
  approvedById: string | null;
  approvedAt: Date | null;
  publishedById: string | null;
  publishedAt: Date | null;
}

export function evaluateApproveExaminationPolicy(params: {
  actorUserId: string;
  resultStatus: ExamResultStatusValue;
  isActive: boolean;
  capabilities: Pick<ExamLifecycleActorCapabilities, "canApproveResults">;
  metadata: LifecycleMetadataSnapshot;
  calculationState: ExamResultCalculationState;
  subjectCount: number;
  activeRegistrationCount: number;
  unexpectedOrphanResultCount: number;
  hasIncompleteOrDraftMarks: boolean;
  sodEvidence: SeparationOfDutiesEvidence;
}): {
  allowed: boolean;
  targetStatus: "APPROVED";
  sodBlocked: boolean;
  reason?: string;
} {
  const {
    actorUserId,
    resultStatus,
    isActive,
    capabilities,
    metadata,
    calculationState,
    subjectCount,
    activeRegistrationCount,
    unexpectedOrphanResultCount,
    hasIncompleteOrDraftMarks,
    sodEvidence,
  } = params;

  if (!capabilities.canApproveResults) {
    return {
      allowed: false,
      targetStatus: "APPROVED",
      sodBlocked: false,
      reason:
        "Forbidden: missing non-portal 'examinations:results_approve' permission.",
    };
  }

  if (!isActive) {
    return {
      allowed: false,
      targetStatus: "APPROVED",
      sodBlocked: false,
      reason: "Cannot approve results for an inactive examination.",
    };
  }

  if (resultStatus !== "UNDER_REVIEW") {
    return {
      allowed: false,
      targetStatus: "APPROVED",
      sodBlocked: false,
      reason: `Results can only be approved from 'UNDER_REVIEW' status (current: '${resultStatus}').`,
    };
  }

  if (
    !metadata.submittedById ||
    !metadata.submittedAt ||
    !metadata.reviewedById ||
    !metadata.reviewedAt
  ) {
    return {
      allowed: false,
      targetStatus: "APPROVED",
      sodBlocked: false,
      reason:
        "Lifecycle metadata inconsistency: marks submission and review timestamps are required before approval.",
    };
  }

  if (
    metadata.approvedById !== null ||
    metadata.approvedAt !== null ||
    metadata.publishedById !== null ||
    metadata.publishedAt !== null
  ) {
    return {
      allowed: false,
      targetStatus: "APPROVED",
      sodBlocked: false,
      reason:
        "Lifecycle metadata inconsistency: unexpected prior approval or publication metadata found on unapproved examination.",
    };
  }

  const sod = evaluateApprovalSeparationOfDuties({
    actorUserId,
    evidence: sodEvidence,
  });
  if (!sod.allowed) {
    return {
      allowed: false,
      targetStatus: "APPROVED",
      sodBlocked: true,
      reason: sod.reason,
    };
  }

  if (subjectCount === 0 || activeRegistrationCount === 0) {
    return {
      allowed: false,
      targetStatus: "APPROVED",
      sodBlocked: false,
      reason:
        "Cannot approve results: examination must have configured subjects and active registered students.",
    };
  }

  if (unexpectedOrphanResultCount > 0) {
    return {
      allowed: false,
      targetStatus: "APPROVED",
      sodBlocked: false,
      reason: `Cannot approve results: ${unexpectedOrphanResultCount} orphaned or inactive result record(s) exist.`,
    };
  }

  if (hasIncompleteOrDraftMarks) {
    return {
      allowed: false,
      targetStatus: "APPROVED",
      sodBlocked: false,
      reason:
        "Cannot approve results while any registered candidate has missing or draft marks.",
    };
  }

  if (calculationState !== "CALCULATED_CURRENT") {
    return {
      allowed: false,
      targetStatus: "APPROVED",
      sodBlocked: false,
      reason:
        calculationState === "NOT_CALCULATED"
          ? "Cannot approve before calculating and saving results in UNDER_REVIEW."
          : "Persisted results are stale after source mark or registration changes. Recalculate results before approving.",
    };
  }

  return {
    allowed: true,
    targetStatus: "APPROVED",
    sodBlocked: false,
  };
}

export function evaluateRejectAtApprovalPolicy(params: {
  resultStatus: ExamResultStatusValue;
  isActive: boolean;
  capabilities: Pick<ExamLifecycleActorCapabilities, "canApproveResults">;
  metadata: LifecycleMetadataSnapshot;
  reason?: string;
}): {
  allowed: boolean;
  targetStatus: "RETURNED_FOR_CORRECTION";
  reason?: string;
} {
  const { resultStatus, isActive, capabilities, metadata, reason } = params;

  if (!capabilities.canApproveResults) {
    return {
      allowed: false,
      targetStatus: "RETURNED_FOR_CORRECTION",
      reason:
        "Forbidden: missing non-portal 'examinations:results_approve' permission.",
    };
  }

  if (!isActive) {
    return {
      allowed: false,
      targetStatus: "RETURNED_FOR_CORRECTION",
      reason: "Cannot reject results for an inactive examination.",
    };
  }

  if (resultStatus !== "UNDER_REVIEW") {
    return {
      allowed: false,
      targetStatus: "RETURNED_FOR_CORRECTION",
      reason: `Approval rejection is only allowed from 'UNDER_REVIEW' status (current: '${resultStatus}').`,
    };
  }

  if (
    metadata.approvedById !== null ||
    metadata.approvedAt !== null ||
    metadata.publishedById !== null ||
    metadata.publishedAt !== null
  ) {
    return {
      allowed: false,
      targetStatus: "RETURNED_FOR_CORRECTION",
      reason:
        "Lifecycle metadata inconsistency: unexpected approval or publication metadata found.",
    };
  }

  const trimmed = reason?.trim() ?? "";
  if (trimmed.length < 3 || trimmed.length > 300) {
    return {
      allowed: false,
      targetStatus: "RETURNED_FOR_CORRECTION",
      reason:
        "A rejection reason between 3 and 300 characters is mandatory.",
    };
  }

  return {
    allowed: true,
    targetStatus: "RETURNED_FOR_CORRECTION",
  };
}

export function evaluatePublishExaminationPolicy(params: {
  resultStatus: ExamResultStatusValue;
  isActive: boolean;
  capabilities: Pick<ExamLifecycleActorCapabilities, "canPublishResults">;
  metadata: LifecycleMetadataSnapshot;
  calculationState: ExamResultCalculationState;
  subjectCount: number;
  activeRegistrationCount: number;
  unexpectedOrphanResultCount: number;
  hasIncompleteOrDraftMarks: boolean;
}): {
  allowed: boolean;
  targetStatus: "PUBLISHED";
  reason?: string;
} {
  const {
    resultStatus,
    isActive,
    capabilities,
    metadata,
    calculationState,
    subjectCount,
    activeRegistrationCount,
    unexpectedOrphanResultCount,
    hasIncompleteOrDraftMarks,
  } = params;

  if (!capabilities.canPublishResults) {
    return {
      allowed: false,
      targetStatus: "PUBLISHED",
      reason:
        "Forbidden: missing non-portal 'examinations:results_publish' permission.",
    };
  }

  if (!isActive) {
    return {
      allowed: false,
      targetStatus: "PUBLISHED",
      reason: "Cannot publish results for an inactive examination.",
    };
  }

  if (resultStatus !== "APPROVED") {
    return {
      allowed: false,
      targetStatus: "PUBLISHED",
      reason: `Results can only be published from 'APPROVED' status (current: '${resultStatus}').`,
    };
  }

  if (
    !metadata.submittedById ||
    !metadata.submittedAt ||
    !metadata.reviewedById ||
    !metadata.reviewedAt ||
    !metadata.approvedById ||
    !metadata.approvedAt
  ) {
    return {
      allowed: false,
      targetStatus: "PUBLISHED",
      reason:
        "Lifecycle metadata inconsistency: valid submission, review, and prior approval metadata are required before publication.",
    };
  }

  if (metadata.publishedById !== null || metadata.publishedAt !== null) {
    return {
      allowed: false,
      targetStatus: "PUBLISHED",
      reason:
        "Lifecycle metadata inconsistency: examination already carries publication metadata.",
    };
  }

  if (subjectCount === 0 || activeRegistrationCount === 0) {
    return {
      allowed: false,
      targetStatus: "PUBLISHED",
      reason:
        "Cannot publish results without configured subjects and active registered students.",
    };
  }

  if (unexpectedOrphanResultCount > 0) {
    return {
      allowed: false,
      targetStatus: "PUBLISHED",
      reason: `Cannot publish results: ${unexpectedOrphanResultCount} orphaned or inactive result record(s) exist.`,
    };
  }

  if (hasIncompleteOrDraftMarks || calculationState !== "CALCULATED_CURRENT") {
    return {
      allowed: false,
      targetStatus: "PUBLISHED",
      reason:
        "Cannot publish results: source marks or calculated results are stale or incomplete.",
    };
  }

  return {
    allowed: true,
    targetStatus: "PUBLISHED",
  };
}

export function evaluateReopenExaminationPolicy(params: {
  resultStatus: ExamResultStatusValue;
  capabilities: Pick<ExamLifecycleActorCapabilities, "canPublishResults">;
  metadata: LifecycleMetadataSnapshot;
  reason?: string;
}): {
  allowed: boolean;
  targetStatus: "RETURNED_FOR_CORRECTION";
  reason?: string;
} {
  const { resultStatus, capabilities, metadata, reason } = params;

  if (!capabilities.canPublishResults) {
    return {
      allowed: false,
      targetStatus: "RETURNED_FOR_CORRECTION",
      reason:
        "Forbidden: missing non-portal 'examinations:results_publish' permission to reopen published results.",
    };
  }

  if (resultStatus !== "PUBLISHED") {
    return {
      allowed: false,
      targetStatus: "RETURNED_FOR_CORRECTION",
      reason: `Only 'PUBLISHED' examinations can be reopened (current: '${resultStatus}').`,
    };
  }

  if (
    !metadata.approvedById ||
    !metadata.approvedAt ||
    !metadata.publishedById ||
    !metadata.publishedAt
  ) {
    return {
      allowed: false,
      targetStatus: "RETURNED_FOR_CORRECTION",
      reason:
        "Lifecycle metadata inconsistency: valid prior approval and publication records are required to reopen a published examination.",
    };
  }

  const trimmed = reason?.trim() ?? "";
  if (trimmed.length < 3 || trimmed.length > 300) {
    return {
      allowed: false,
      targetStatus: "RETURNED_FOR_CORRECTION",
      reason:
        "A reopening reason between 3 and 300 characters is mandatory.",
    };
  }

  return {
    allowed: true,
    targetStatus: "RETURNED_FOR_CORRECTION",
  };
}
