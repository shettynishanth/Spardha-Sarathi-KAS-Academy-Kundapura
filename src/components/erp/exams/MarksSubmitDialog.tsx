"use client";

import { useState, useTransition } from "react";
import { AlertCircle, CheckCircle2, Loader2, Send } from "lucide-react";
import {
  resubmitReturnedExaminationMarksAction,
  submitExaminationMarksAction,
  submitSubjectExamMarksAction,
} from "@/app/erp/exams/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type MarksSubmitDialogMode = "subject" | "examination" | "resubmit";

interface MarksSubmitDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: MarksSubmitDialogMode;
  examinationId: string;
  examCode: string;
  examSubjectId?: string;
  subjectLabel?: string;
  registeredCount?: number;
  subjectCount?: number;
  onSuccess: (message: string) => void;
}

export function MarksSubmitDialog({
  open,
  onOpenChange,
  mode,
  examinationId,
  examCode,
  examSubjectId,
  subjectLabel,
  registeredCount = 0,
  subjectCount = 0,
  onSuccess,
}: MarksSubmitDialogProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const title =
    mode === "subject"
      ? `Submit Subject Marks`
      : mode === "resubmit"
      ? "Resubmit Examination Marks for Review"
      : "Submit All Examination Marks for Review";

  const description =
    mode === "subject"
      ? `Submitting marks for ${subjectLabel ?? "this subject"} (${registeredCount} registered student(s)) locks regular draft entry for this subject. Future changes will require authorized mark correction with a reason.`
      : mode === "resubmit"
      ? `Resubmit corrected marks for examination '${examCode}' back to the review queue (UNDER_REVIEW / MARKS_SUBMITTED workflow).`
      : `Submit all ${subjectCount} subject(s) of examination '${examCode}' for marks review. After submission, draft marks entry closes across the examination.`;

  const handleConfirm = () => {
    setError(null);
    const trimmedReason = reason.trim();

    if (trimmedReason.length > 300) {
      setError("Reason note cannot exceed 300 characters.");
      return;
    }

    startTransition(async () => {
      const res =
        mode === "subject"
          ? await submitSubjectExamMarksAction({
              examinationId,
              examSubjectId: examSubjectId ?? "",
            })
          : mode === "resubmit"
          ? await resubmitReturnedExaminationMarksAction(
              examinationId,
              trimmedReason || undefined
            )
          : await submitExaminationMarksAction(
              examinationId,
              trimmedReason || undefined
            );

      if (!res.ok) {
        setError(res.message ?? "Failed to submit examination marks.");
        return;
      }

      setReason("");
      onOpenChange(false);
      onSuccess(
        res.message ??
          (mode === "subject"
            ? "Subject marks submitted successfully."
            : mode === "resubmit"
            ? "Examination marks resubmitted for review."
            : "Examination marks submitted for review.")
      );
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="rounded-md border border-royal-200 bg-royal-50/70 px-3.5 py-2.5 text-xs text-navy-900 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-royal-700 shrink-0 mt-0.5" />
            <span>
              All eligible registered candidates are accounted for with valid
              numeric scores, 0 marks, ABSENT, or EXEMPT status.
            </span>
          </div>

          {mode !== "subject" && (
            <div className="space-y-1.5">
              <label
                htmlFor="marks-submit-reason"
                className="text-xs font-semibold text-navy-900"
              >
                Submission Note (Optional, max 300 chars)
              </label>
              <textarea
                id="marks-submit-reason"
                rows={3}
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Optional note for reviewers..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-navy-900 focus:border-royal-600 focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div className="rounded-md border border-saffron-200 bg-saffron-50 px-3 py-2 text-xs text-saffron-700 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="royal"
            onClick={handleConfirm}
            disabled={isPending}
          >
            {isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Send className="mr-2 h-4 w-4" />
            )}
            Confirm Submission
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
