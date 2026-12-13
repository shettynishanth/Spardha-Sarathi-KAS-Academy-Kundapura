"use client";

import { useState, useTransition } from "react";
import { AlertCircle, Loader2, RotateCcw } from "lucide-react";
import { returnExaminationMarksForCorrectionAction } from "@/app/erp/exams/actions";
import { examReturnForCorrectionSchema } from "@/lib/validations/stage4d-phase5";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface ReturnMarksForCorrectionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  examinationId: string;
  examCode: string;
  onSuccess: (message: string) => void;
}

export function ReturnMarksForCorrectionDialog({
  open,
  onOpenChange,
  examinationId,
  examCode,
  onSuccess,
}: ReturnMarksForCorrectionDialogProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = examReturnForCorrectionSchema.safeParse({
      examinationId,
      reason,
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ??
          "Please provide a clear return reason (3 to 300 characters)."
      );
      return;
    }

    startTransition(async () => {
      const res = await returnExaminationMarksForCorrectionAction(
        parsed.data.examinationId,
        parsed.data.reason
      );

      if (!res.ok) {
        setError(
          res.message ?? "Failed to return examination marks for correction."
        );
        return;
      }

      setReason("");
      onOpenChange(false);
      onSuccess(
        res.message ?? `Examination '${examCode}' returned for correction.`
      );
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Return Examination Marks for Correction</DialogTitle>
            <DialogDescription>
              Returning examination &apos;{examCode}&apos; moves its workflow
              status to RETURNED_FOR_CORRECTION. Regular faculty draft entry
              remains locked; only authorized correctors may adjust submitted
              marks with mandatory correction reasons.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-4">
            <div className="space-y-1.5">
              <label
                htmlFor="return-correction-reason"
                className="text-xs font-semibold text-navy-900"
              >
                Mandatory Return Reason (3–300 characters) *
              </label>
              <textarea
                id="return-correction-reason"
                rows={4}
                required
                minLength={3}
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain which subject or student marks require authorized correction..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-navy-900 focus:border-royal-600 focus:outline-none"
              />
              <div className="text-right text-[11px] text-slate-500 tabular-nums">
                {reason.trim().length} / 300
              </div>
            </div>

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
            <Button type="submit" variant="accent" disabled={isPending}>
              {isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RotateCcw className="mr-2 h-4 w-4" />
              )}
              Return for Correction
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
