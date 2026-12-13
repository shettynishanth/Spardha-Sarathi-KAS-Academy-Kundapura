"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { AlertCircle, AlertTriangle, Loader2 } from "lucide-react";
import {
  createExamSubjectAction,
  updateExamSubjectAction,
} from "@/app/erp/exams/actions";
import type {
  CrossExamTimetableConflict,
  ExamSubjectDto,
} from "@/lib/services/examination-phase4";
import {
  detectSubjectScheduleOverlaps,
  validateSubjectDurationConsistency,
  validateSubjectExamDateWindow,
} from "@/lib/services/examination-scope";
import {
  examSubjectCreateSchema,
  examSubjectUpdateSchema,
} from "@/lib/validations/stage4d";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ExamSubjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  examinationId: string;
  examStartDate: string;
  examEndDate: string;
  existingSubjects: ExamSubjectDto[];
  subjectToEdit: ExamSubjectDto | null;
  onSuccess: (payload: {
    message: string;
    warnings: CrossExamTimetableConflict[];
  }) => void;
}

export function ExamSubjectDialog({
  open,
  onOpenChange,
  examinationId,
  examStartDate,
  examEndDate,
  existingSubjects,
  subjectToEdit,
  onSuccess,
}: ExamSubjectDialogProps) {
  const isEdit = Boolean(subjectToEdit);
  const [isPending, startTransition] = useTransition();

  const [subjectCode, setSubjectCode] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [maxMarks, setMaxMarks] = useState("100");
  const [passingMarks, setPassingMarks] = useState("35");
  const [examDate, setExamDate] = useState(examStartDate);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("11:00");
  const [durationMinutes, setDurationMinutes] = useState("120");
  const [displayOrder, setDisplayOrder] = useState("1");
  const [instructions, setInstructions] = useState("");

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    setFieldErrors({});

    if (subjectToEdit) {
      setSubjectCode(subjectToEdit.subjectCode);
      setSubjectName(subjectToEdit.subjectName);
      setMaxMarks(String(subjectToEdit.maxMarks));
      setPassingMarks(String(subjectToEdit.passingMarks));
      setExamDate(subjectToEdit.examDate);
      setStartTime(subjectToEdit.startTime);
      setEndTime(subjectToEdit.endTime);
      setDurationMinutes(String(subjectToEdit.durationMinutes));
      setDisplayOrder(String(subjectToEdit.displayOrder));
      setInstructions(subjectToEdit.instructions ?? "");
    } else {
      const nextOrder =
        existingSubjects.reduce(
          (max, item) => Math.max(max, item.displayOrder),
          0
        ) + 1;
      setSubjectCode("");
      setSubjectName("");
      setMaxMarks("100");
      setPassingMarks("35");
      setExamDate(examStartDate);
      setStartTime("09:00");
      setEndTime("11:00");
      setDurationMinutes("120");
      setDisplayOrder(String(nextOrder));
      setInstructions("");
    }
  }, [open, subjectToEdit, existingSubjects, examStartDate]);

  const schedulePreviewNotice = useMemo(() => {
    const windowCheck = validateSubjectExamDateWindow({
      subjectExamDateIso: examDate,
      examinationStartDateIso: examStartDate,
      examinationEndDateIso: examEndDate,
    });
    if (!windowCheck.valid) {
      return { type: "error" as const, text: windowCheck.reason ?? "Date outside exam window." };
    }

    const durationNum = Number(durationMinutes);
    const durationCheck = validateSubjectDurationConsistency({
      startTime,
      endTime,
      durationMinutes: Number.isFinite(durationNum) ? durationNum : 0,
    });
    if (!durationCheck.valid) {
      return { type: "error" as const, text: durationCheck.reason ?? "Invalid time slot." };
    }

    const overlap = detectSubjectScheduleOverlaps({
      candidate: {
        subjectId: subjectToEdit?.id,
        examDateIso: examDate,
        startTime,
        endTime,
      },
      existingSubjects: existingSubjects.map((s) => ({
        id: s.id,
        subjectCode: s.subjectCode,
        subjectName: s.subjectName,
        examDateIso: s.examDate,
        startTime: s.startTime,
        endTime: s.endTime,
      })),
    });
    if (overlap.hasOverlap) {
      return {
        type: "error" as const,
        text: overlap.reason ?? "Schedule overlaps another subject in this examination.",
      };
    }

    return null;
  }, [examDate, examStartDate, examEndDate, startTime, endTime, durationMinutes, existingSubjects, subjectToEdit]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const rawPayload = {
      examinationId,
      ...(subjectToEdit ? { subjectId: subjectToEdit.id } : {}),
      subjectCode,
      subjectName,
      maxMarks,
      passingMarks,
      examDate,
      startTime,
      endTime,
      durationMinutes,
      instructions,
      displayOrder,
    };

    const parsed = isEdit
      ? examSubjectUpdateSchema.safeParse(rawPayload)
      : examSubjectCreateSchema.safeParse(rawPayload);

    if (!parsed.success) {
      setErrorMessage("Please correct the highlighted subject configuration fields.");
      setFieldErrors(parsed.error.flatten().fieldErrors);
      return;
    }

    if (schedulePreviewNotice?.type === "error") {
      setErrorMessage(schedulePreviewNotice.text);
      return;
    }

    const fd = new FormData();
    fd.set("examinationId", examinationId);
    if (subjectToEdit) {
      fd.set("subjectId", subjectToEdit.id);
    }
    fd.set("subjectCode", parsed.data.subjectCode);
    fd.set("subjectName", parsed.data.subjectName);
    fd.set("maxMarks", String(parsed.data.maxMarks));
    fd.set("passingMarks", String(parsed.data.passingMarks));
    fd.set("examDate", parsed.data.examDate);
    fd.set("startTime", parsed.data.startTime);
    fd.set("endTime", parsed.data.endTime);
    fd.set("durationMinutes", String(parsed.data.durationMinutes));
    fd.set("displayOrder", String(parsed.data.displayOrder));
    fd.set("instructions", parsed.data.instructions ?? "");

    startTransition(async () => {
      const res = isEdit
        ? await updateExamSubjectAction({ ok: false }, fd)
        : await createExamSubjectAction({ ok: false }, fd);

      if (!res.ok) {
        setErrorMessage(res.message ?? "Failed to save examination subject.");
        if (res.fieldErrors) {
          setFieldErrors(res.fieldErrors);
        }
        return;
      }

      onOpenChange(false);
      onSuccess({
        message: res.message ?? "Subject saved.",
        warnings: res.warnings ?? [],
      });
    });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEdit
              ? `Edit Subject ${subjectToEdit?.subjectCode}`
              : "Add Examination Subject"}
          </DialogTitle>
          <DialogDescription>
            Configure marks, date ({examStartDate} to {examEndDate}), 24-hour
            schedule window, and display order. Back-to-back papers are allowed;
            same-examination time overlaps are blocked.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900 flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {!errorMessage && schedulePreviewNotice && (
            <div
              role="status"
              className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2"
            >
              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <span>{schedulePreviewNotice.text}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="subj-code">Subject Code *</Label>
              <Input
                id="subj-code"
                value={subjectCode}
                onChange={(e) => setSubjectCode(e.target.value.toUpperCase())}
                placeholder="e.g. GS1"
                disabled={isPending}
                required
                aria-invalid={Boolean(fieldErrors.subjectCode)}
              />
              {fieldErrors.subjectCode?.[0] && (
                <p className="text-xs text-red-600">{fieldErrors.subjectCode[0]}</p>
              )}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="subj-name">Subject Name *</Label>
              <Input
                id="subj-name"
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="e.g. General Studies Paper I"
                disabled={isPending}
                required
                aria-invalid={Boolean(fieldErrors.subjectName)}
              />
              {fieldErrors.subjectName?.[0] && (
                <p className="text-xs text-red-600">{fieldErrors.subjectName[0]}</p>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="subj-max-marks">Maximum Marks *</Label>
              <Input
                id="subj-max-marks"
                type="number"
                step="0.01"
                min="0.01"
                value={maxMarks}
                onChange={(e) => setMaxMarks(e.target.value)}
                disabled={isPending}
                required
              />
              {fieldErrors.maxMarks?.[0] && (
                <p className="text-xs text-red-600">{fieldErrors.maxMarks[0]}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="subj-passing-marks">Passing Marks *</Label>
              <Input
                id="subj-passing-marks"
                type="number"
                step="0.01"
                min="0"
                value={passingMarks}
                onChange={(e) => setPassingMarks(e.target.value)}
                disabled={isPending}
                required
              />
              {fieldErrors.passingMarks?.[0] && (
                <p className="text-xs text-red-600">
                  {fieldErrors.passingMarks[0]}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="subj-order">Display Order *</Label>
              <Input
                id="subj-order"
                type="number"
                min="1"
                max="500"
                value={displayOrder}
                onChange={(e) => setDisplayOrder(e.target.value)}
                disabled={isPending}
                required
              />
              {fieldErrors.displayOrder?.[0] && (
                <p className="text-xs text-red-600">
                  {fieldErrors.displayOrder[0]}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-1">
              <Label htmlFor="subj-date">Exam Date *</Label>
              <Input
                id="subj-date"
                type="date"
                min={examStartDate}
                max={examEndDate}
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                disabled={isPending}
                required
              />
              {fieldErrors.examDate?.[0] && (
                <p className="text-xs text-red-600">{fieldErrors.examDate[0]}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="subj-start">Start (24h HH:mm) *</Label>
              <Input
                id="subj-start"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                disabled={isPending}
                required
              />
              {fieldErrors.startTime?.[0] && (
                <p className="text-xs text-red-600">{fieldErrors.startTime[0]}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="subj-end">End (24h HH:mm) *</Label>
              <Input
                id="subj-end"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                disabled={isPending}
                required
              />
              {fieldErrors.endTime?.[0] && (
                <p className="text-xs text-red-600">{fieldErrors.endTime[0]}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="subj-duration">Duration (mins) *</Label>
              <Input
                id="subj-duration"
                type="number"
                min="1"
                max="1440"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                disabled={isPending}
                required
              />
              {fieldErrors.durationMinutes?.[0] && (
                <p className="text-xs text-red-600">
                  {fieldErrors.durationMinutes[0]}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="subj-instructions">Instructions (Optional)</Label>
            <textarea
              id="subj-instructions"
              rows={2}
              maxLength={1000}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              disabled={isPending}
              placeholder="Reporting time, permitted stationery, negative marking notes..."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-royal-600 disabled:bg-slate-100"
            />
            {fieldErrors.instructions?.[0] && (
              <p className="text-xs text-red-600">
                {fieldErrors.instructions[0]}
              </p>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="default" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : isEdit ? (
                "Save Changes"
              ) : (
                "Add Subject"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
