"use client";

import { useEffect, useState, useTransition } from "react";
import { AlertCircle, Loader2, PencilLine } from "lucide-react";
import { correctSubmittedExamMarkAction } from "@/app/erp/exams/actions";
import type { ExamMarkRosterRowDto } from "@/lib/services/examination-marks";
import {
  EXAM_MARK_STATUSES,
  EXAM_MARK_STATUS_LABELS,
  examMarkCorrectionSchema,
  validateMarksAgainstSubjectMax,
  type ExamMarkStatusValue,
} from "@/lib/validations/stage4d-phase5";
import { formatMarkDisplayValue } from "@/components/erp/exams/exam-phase5-utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface CorrectMarkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  examinationId: string;
  examSubjectId: string;
  subjectLabel: string;
  subjectMaxMarks: number;
  targetRow: ExamMarkRosterRowDto | null;
  onSuccess: (message: string) => void;
}

export function CorrectMarkDialog({
  open,
  onOpenChange,
  examinationId,
  examSubjectId,
  subjectLabel,
  subjectMaxMarks,
  targetRow,
  onSuccess,
}: CorrectMarkDialogProps) {
  const existingMark = targetRow?.mark ?? null;

  const [status, setStatus] = useState<ExamMarkStatusValue>(
    existingMark?.status ?? "EVALUATED"
  );
  const [marksInput, setMarksInput] = useState(
    existingMark && existingMark.marksObtained !== null
      ? String(existingMark.marksObtained)
      : ""
  );
  const [remarks, setRemarks] = useState(existingMark?.remarks ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!targetRow?.mark) return;
    setStatus(targetRow.mark.status);
    setMarksInput(
      targetRow.mark.status === "EVALUATED" &&
        targetRow.mark.marksObtained !== null
        ? String(targetRow.mark.marksObtained)
        : ""
    );
    setRemarks(targetRow.mark.remarks ?? "");
    setReason("");
    setError(null);
  }, [targetRow, open]);

  if (!targetRow || !existingMark) {
    return null;
  }

  const handleStatusChange = (nextStatus: ExamMarkStatusValue) => {
    setStatus(nextStatus);
    if (nextStatus !== "EVALUATED") {
      setMarksInput("");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    let parsedMarks: number | null = null;
    if (status === "EVALUATED") {
      const trimmed = marksInput.trim();
      if (trimmed.length === 0) {
        setError(
          "EVALUATED mark corrections require numeric marks (0 or higher)."
        );
        return;
      }
      const num = Number(trimmed);
      if (!Number.isFinite(num)) {
        setError("Marks must be a finite number.");
        return;
      }
      parsedMarks = num;
    }

    const parsed = examMarkCorrectionSchema.safeParse({
      examinationId,
      examSubjectId,
      markId: existingMark.id,
      status,
      marksObtained: parsedMarks,
      remarks,
      reason,
      expectedUpdatedAt: existingMark.updatedAt,
    });

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ??
          "Please fix the correction fields below."
      );
      return;
    }

    const maxCheck = validateMarksAgainstSubjectMax(
      parsed.data.marksObtained,
      subjectMaxMarks
    );
    if (!maxCheck.valid) {
      setError(maxCheck.reason ?? `Marks cannot exceed ${subjectMaxMarks}.`);
      return;
    }

    startTransition(async () => {
      const res = await correctSubmittedExamMarkAction(parsed.data);
      if (!res.ok) {
        setError(res.message ?? "Failed to correct submitted mark.");
        return;
      }

      onOpenChange(false);
      onSuccess(
        res.message ??
          "Submitted mark updated with immutable correction history."
      );
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Correct Submitted Mark</DialogTitle>
            <DialogDescription>
              Authorized correction creates an immutable audit record in
              correction history.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
              <div className="font-semibold text-navy-900">
                {targetRow.studentName} ({targetRow.admissionNumber})
              </div>
              <div className="text-slate-600">{subjectLabel}</div>
              <div className="pt-1 text-slate-700">
                Current Value:{" "}
                <strong className="text-navy-900">
                  {formatMarkDisplayValue(
                    existingMark.status,
                    existingMark.marksObtained,
                    subjectMaxMarks
                  )}
                </strong>
                {existingMark.remarks ? ` • "${existingMark.remarks}"` : ""}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="correct-mark-status"
                  className="text-xs font-semibold text-navy-900"
                >
                  Proposed Status *
                </label>
                <select
                  id="correct-mark-status"
                  value={status}
                  onChange={(e) =>
                    handleStatusChange(e.target.value as ExamMarkStatusValue)
                  }
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 focus:border-royal-600 focus:outline-none"
                >
                  {EXAM_MARK_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {EXAM_MARK_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="correct-mark-score"
                  className="text-xs font-semibold text-navy-900"
                >
                  Proposed Marks (Max {subjectMaxMarks})
                </label>
                <Input
                  id="correct-mark-score"
                  type="number"
                  step="0.01"
                  min={0}
                  max={subjectMaxMarks}
                  disabled={status !== "EVALUATED"}
                  value={status === "EVALUATED" ? marksInput : ""}
                  placeholder={
                    status === "EVALUATED"
                      ? "Enter score"
                      : EXAM_MARK_STATUS_LABELS[status]
                  }
                  onChange={(e) => setMarksInput(e.target.value)}
                  className="h-10 tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="correct-mark-remarks"
                className="text-xs font-semibold text-navy-900"
              >
                Remarks (Optional, max 300 chars)
              </label>
              <Input
                id="correct-mark-remarks"
                type="text"
                maxLength={300}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Updated evaluator remarks..."
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="correct-mark-reason"
                className="text-xs font-semibold text-navy-900"
              >
                Mandatory Correction Reason (3–300 chars) *
              </label>
              <textarea
                id="correct-mark-reason"
                rows={3}
                required
                minLength={3}
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="State exact reason for altering this submitted mark..."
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
            <Button type="submit" variant="royal" disabled={isPending}>
              {isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <PencilLine className="mr-2 h-4 w-4" />
              )}
              Save Authorized Correction
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
