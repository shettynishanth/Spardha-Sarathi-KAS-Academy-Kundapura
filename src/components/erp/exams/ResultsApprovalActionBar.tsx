"use client";

import { useState, useTransition } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Loader2,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  approveExaminationResultsAction,
  publishExaminationResultsAction,
  rejectExaminationResultsApprovalAction,
  reopenPublishedExaminationResultsAction,
} from "@/app/erp/exams/actions";
import type { ExamLifecycleActorCapabilities } from "@/lib/services/examination-lifecycle-scope";
import type { ExamResultStatusValue } from "@/lib/validations/stage4d";
import type { ExamResultCalculationState } from "@/lib/validations/stage4d-phase5-results";
import {
  examResultsRejectApprovalSchema,
  examResultsReopenSchema,
} from "@/lib/validations/stage4d-phase6";
import { formatUtcTimestamp } from "@/components/erp/exams/exam-phase5-utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type GovernanceDialogMode = "approve" | "reject" | "publish" | "reopen" | null;

interface ResultsApprovalActionBarProps {
  examinationId: string;
  examCode: string;
  resultStatus: ExamResultStatusValue;
  isActive: boolean;
  calculationState: ExamResultCalculationState;
  hasUnexpectedOrphans: boolean;
  activeRegisteredCount: number;
  persistedResultCount: number;
  approvedBy: { fullName: string; email: string } | null;
  approvedAt: string | null;
  publishedBy: { fullName: string; email: string } | null;
  publishedAt: string | null;
  lastDecisionReason: string | null;
  lifecycleCapabilities: ExamLifecycleActorCapabilities;
  separationOfDuties: {
    allowed: boolean;
    participatedRoles: string[];
    reason?: string;
  };
  onTransitionSuccess: (message: string) => void | Promise<void>;
}

export function ResultsApprovalActionBar({
  examinationId,
  examCode,
  resultStatus,
  isActive,
  calculationState,
  hasUnexpectedOrphans,
  activeRegisteredCount,
  persistedResultCount,
  approvedBy,
  approvedAt,
  publishedBy,
  publishedAt,
  lastDecisionReason,
  lifecycleCapabilities,
  separationOfDuties,
  onTransitionSuccess,
}: ResultsApprovalActionBarProps) {
  const [dialogMode, setDialogMode] = useState<GovernanceDialogMode>(null);
  const [reason, setReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const { canApproveResults, canPublishResults } = lifecycleCapabilities;
  if (!canApproveResults && !canPublishResults) {
    return null;
  }

  const resultsCurrent =
    calculationState === "CALCULATED_CURRENT" &&
    !hasUnexpectedOrphans &&
    activeRegisteredCount > 0 &&
    persistedResultCount === activeRegisteredCount;

  const canApproveNow =
    canApproveResults &&
    isActive &&
    resultStatus === "UNDER_REVIEW" &&
    resultsCurrent &&
    separationOfDuties.allowed;

  const canRejectAtApprovalNow =
    canApproveResults && isActive && resultStatus === "UNDER_REVIEW";

  const canPublishNow =
    canPublishResults &&
    isActive &&
    resultStatus === "APPROVED" &&
    resultsCurrent &&
    Boolean(approvedBy && approvedAt);

  const canReopenNow =
    canPublishResults &&
    resultStatus === "PUBLISHED" &&
    Boolean(publishedBy && publishedAt);

  const mandatoryReasonRequired =
    dialogMode === "reject" || dialogMode === "reopen";

  const handleOpenDialog = (mode: GovernanceDialogMode) => {
    setReason("");
    setActionError(null);
    setDialogMode(mode);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dialogMode) return;
    setActionError(null);

    const trimmed = reason.trim();
    if (dialogMode === "reject") {
      const check = examResultsRejectApprovalSchema.safeParse({
        examinationId,
        reason: trimmed,
      });
      if (!check.success) {
        setActionError(
          check.error.issues[0]?.message ??
            "A rejection reason between 3 and 300 characters is mandatory."
        );
        return;
      }
    } else if (dialogMode === "reopen") {
      const check = examResultsReopenSchema.safeParse({
        examinationId,
        reason: trimmed,
      });
      if (!check.success) {
        setActionError(
          check.error.issues[0]?.message ??
            "A reopening reason between 3 and 300 characters is mandatory."
        );
        return;
      }
    } else if (trimmed.length > 300) {
      setActionError("Decision note cannot exceed 300 characters.");
      return;
    }

    startTransition(async () => {
      const res =
        dialogMode === "approve"
          ? await approveExaminationResultsAction(
              examinationId,
              trimmed || undefined
            )
          : dialogMode === "reject"
          ? await rejectExaminationResultsApprovalAction(examinationId, trimmed)
          : dialogMode === "publish"
          ? await publishExaminationResultsAction(
              examinationId,
              trimmed || undefined
            )
          : await reopenPublishedExaminationResultsAction(
              examinationId,
              trimmed
            );

      if (!res.ok) {
        setActionError(
          res.message ?? "Failed to update examination governance status."
        );
        return;
      }

      const msg = res.message ?? "Examination status updated successfully.";
      setDialogMode(null);
      setReason("");
      setFeedback({ ok: true, message: msg });
      await onTransitionSuccess(msg);
    });
  };

  return (
    <div className="space-y-3">
      <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-royal-600" />
              <h4 className="font-display text-sm font-bold text-navy-900">
                Approval &amp; Publication Governance
              </h4>
            </div>
            <p className="text-xs text-slate-600">
              {resultStatus === "UNDER_REVIEW"
                ? "Verify calculated results before approving. Approval locks mark edits permanently unless rejected for correction."
                : resultStatus === "APPROVED"
                ? `Approved by ${approvedBy?.fullName ?? "Approver"} on ${formatUtcTimestamp(approvedAt)}. Ready to publish to student & parent portals.`
                : resultStatus === "PUBLISHED"
                ? `Published by ${publishedBy?.fullName ?? "Publisher"} on ${formatUtcTimestamp(publishedAt)}. Visible in student and parent portals.`
                : `Current workflow status is ${resultStatus}. Approval and publication controls unlock once marks are verified and current in UNDER_REVIEW.`}
            </p>
            {lastDecisionReason && (
              <p className="text-[11px] text-slate-500">
                Last decision note: <span className="italic">{lastDecisionReason}</span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canApproveResults && resultStatus === "UNDER_REVIEW" && (
              <>
                <Button
                  type="button"
                  variant="royal"
                  disabled={!canApproveNow || isPending}
                  onClick={() => handleOpenDialog("approve")}
                >
                  <ShieldCheck className="mr-2 h-4 w-4" />
                  Approve Results
                </Button>
                <Button
                  type="button"
                  variant="accent"
                  disabled={!canRejectAtApprovalNow || isPending}
                  onClick={() => handleOpenDialog("reject")}
                >
                  <RotateCcw className="mr-2 h-4 w-4" />
                  Reject &amp; Return for Correction
                </Button>
              </>
            )}

            {canPublishResults && resultStatus === "APPROVED" && (
              <Button
                type="button"
                variant="royal"
                disabled={!canPublishNow || isPending}
                onClick={() => handleOpenDialog("publish")}
              >
                <Globe className="mr-2 h-4 w-4" />
                Publish Results
              </Button>
            )}

            {canPublishResults && resultStatus === "PUBLISHED" && (
              <Button
                type="button"
                variant="outline"
                disabled={!canReopenNow || isPending}
                onClick={() => handleOpenDialog("reopen")}
              >
                <RotateCcw className="mr-2 h-4 w-4" />
                Reopen Published Results
              </Button>
            )}
          </div>
        </div>

        {/* Separation-of-duties warning when current approver participated in marks */}
        {canApproveResults &&
          resultStatus === "UNDER_REVIEW" &&
          !separationOfDuties.allowed && (
            <div className="rounded border border-saffron-200 bg-saffron-50 px-3 py-2 text-xs text-saffron-800 flex items-start gap-2">
              <ShieldAlert className="h-4 w-4 text-saffron-700 shrink-0 mt-0.5" />
              <span>{separationOfDuties.reason}</span>
            </div>
          )}

        {canApproveResults &&
          resultStatus === "UNDER_REVIEW" &&
          separationOfDuties.allowed &&
          !resultsCurrent && (
            <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-navy-900" />
              <span>
                {calculationState === "NOT_CALCULATED"
                  ? "Calculate and save results before approving this examination."
                  : calculationState === "STALE"
                  ? "Calculated results are stale. Recalculate results before approving."
                  : "All registered candidates must have current, consistent saved results before approval."}
              </span>
            </div>
          )}
      </div>

      {feedback && (
        <div
          className={`rounded-md border px-4 py-3 text-xs flex items-center gap-2 ${
            feedback.ok
              ? "border-royal-200 bg-royal-50 text-royal-800"
              : "border-saffron-200 bg-saffron-50 text-saffron-700"
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      <Dialog
        open={dialogMode !== null}
        onOpenChange={(open) => {
          if (!open && !isPending) setDialogMode(null);
        }}
      >
        <DialogContent className="sm:max-w-[500px]">
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>
                {dialogMode === "approve"
                  ? `Approve Results — ${examCode}`
                  : dialogMode === "reject"
                  ? `Reject Approval — ${examCode}`
                  : dialogMode === "publish"
                  ? `Publish Official Results — ${examCode}`
                  : `Reopen Published Results — ${examCode}`}
              </DialogTitle>
              <DialogDescription>
                {dialogMode === "approve"
                  ? `Confirm approval of all ${persistedResultCount} calculated student result(s). Marks and calculations are locked until published or reopened.`
                  : dialogMode === "reject"
                  ? "Rejecting approval returns this examination to RETURNED_FOR_CORRECTION so marks can be corrected and resubmitted."
                  : dialogMode === "publish"
                  ? `Publishing exposes official results of ${persistedResultCount} registered student(s) to eligible Student and Parent portals immediately.`
                  : "Reopening immediately revokes Student & Parent portal visibility, clears current approval/publication sign-offs, and returns the examination to RETURNED_FOR_CORRECTION."}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="lifecycle-decision-reason"
                    className="text-xs font-semibold text-navy-900"
                  >
                    {mandatoryReasonRequired
                      ? "Mandatory Reason (3–300 characters) *"
                      : "Decision Note (Optional, max 300 characters)"}
                  </label>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {reason.trim().length} / 300
                  </span>
                </div>
                <textarea
                  id="lifecycle-decision-reason"
                  rows={3}
                  required={mandatoryReasonRequired}
                  minLength={mandatoryReasonRequired ? 3 : undefined}
                  maxLength={300}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={
                    mandatoryReasonRequired
                      ? "State clear academic or administrative reason..."
                      : "Optional sign-off note..."
                  }
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-navy-900 focus:border-royal-600 focus:outline-none"
                />
              </div>

              {actionError && (
                <div className="rounded-md border border-saffron-200 bg-saffron-50 px-3 py-2 text-xs text-saffron-700 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{actionError}</span>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => setDialogMode(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant={
                  dialogMode === "reject" || dialogMode === "reopen"
                    ? "accent"
                    : "royal"
                }
                disabled={isPending}
              >
                {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {dialogMode === "approve"
                  ? "Confirm Approval"
                  : dialogMode === "reject"
                  ? "Confirm Rejection"
                  : dialogMode === "publish"
                  ? "Confirm Publication"
                  : "Confirm Reopen"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
