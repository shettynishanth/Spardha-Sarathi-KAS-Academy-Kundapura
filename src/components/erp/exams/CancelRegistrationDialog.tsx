"use client";

import { useEffect, useState, useTransition } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { cancelExamRegistrationAction } from "@/app/erp/exams/actions";
import type { ExamRegistrationDto } from "@/lib/services/examination-registration";
import { examRegistrationCancelSchema } from "@/lib/validations/stage4d";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

interface CancelRegistrationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  examinationId: string;
  registration: ExamRegistrationDto | null;
  onSuccess: (message: string) => void;
}

export function CancelRegistrationDialog({
  open,
  onOpenChange,
  examinationId,
  registration,
  onSuccess,
}: CancelRegistrationDialogProps) {
  const [reason, setReason] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    setReason("");
    setErrorMessage(null);
  }, [open, registration?.id]);

  if (!registration) return null;

  const handleConfirm = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const parsed = examRegistrationCancelSchema.safeParse({
      examinationId,
      registrationId: registration.id,
      reason,
    });
    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ??
          "Cancellation reason must be between 3 and 300 characters."
      );
      return;
    }

    startTransition(async () => {
      const res = await cancelExamRegistrationAction(
        examinationId,
        registration.id,
        parsed.data.reason
      );
      if (!res.ok) {
        setErrorMessage(
          res.message ?? "Unable to cancel this student's registration."
        );
        return;
      }
      onOpenChange(false);
      onSuccess(
        res.message ??
          `Registration for ${registration.student.fullName} cancelled.`
      );
    });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel Student Registration</DialogTitle>
          <DialogDescription>
            Cancel registration for{" "}
            <strong>
              {registration.student.fullName} ({registration.student.admissionNumber})
            </strong>
            . Registrations that already have recorded marks or calculated results
            cannot be cancelled.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleConfirm} className="space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900 flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="cancel-reg-reason">Cancellation Reason *</Label>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {reason.trim().length} / 300
              </span>
            </div>
            <textarea
              id="cancel-reg-reason"
              rows={3}
              maxLength={300}
              required
              disabled={isPending}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this student's registration is being cancelled (min 3 characters)..."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-royal-600 disabled:bg-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
            >
              Keep Registration
            </Button>
            <Button
              type="submit"
              variant="accent"
              disabled={isPending}
              className="bg-red-700 hover:bg-red-800"
            >
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Cancelling...
                </>
              ) : (
                "Confirm Cancel"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
