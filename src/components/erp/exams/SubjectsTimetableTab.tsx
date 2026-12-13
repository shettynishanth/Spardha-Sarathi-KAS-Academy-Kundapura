"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
} from "lucide-react";
import {
  deleteExamSubjectAction,
  reorderExamSubjectsAction,
} from "@/app/erp/exams/actions";
import type {
  CrossExamTimetableConflict,
  ExamSubjectDto,
} from "@/lib/services/examination-phase4";
import type { ExamResultStatusValue } from "@/lib/validations/stage4d";
import {
  computeSubjectsSummary,
  getDisplayOrderedSubjects,
  moveSubjectIdInOrder,
} from "@/components/erp/exams/exam-phase4-utils";
import { ExamSubjectDialog } from "@/components/erp/exams/ExamSubjectDialog";
import { ExamSubjectTable } from "@/components/erp/exams/ExamSubjectTable";
import {
  CrossExamConflictBanner,
  ExamTimetableView,
} from "@/components/erp/exams/ExamTimetableView";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface SubjectsTimetableTabProps {
  examinationId: string;
  examCode: string;
  examStartDate: string;
  examEndDate: string;
  resultStatus: ExamResultStatusValue;
  canManage: boolean;
  isPortalOnlyView: boolean;
  initialSubjects: ExamSubjectDto[];
  initialCrossExamConflicts: CrossExamTimetableConflict[];
}

export function SubjectsTimetableTab({
  examinationId,
  examCode,
  examStartDate,
  examEndDate,
  resultStatus,
  canManage,
  isPortalOnlyView,
  initialSubjects,
  initialCrossExamConflicts,
}: SubjectsTimetableTabProps) {
  const router = useRouter();
  const [subjects, setSubjects] = useState<ExamSubjectDto[]>(() =>
    getDisplayOrderedSubjects(initialSubjects)
  );
  const [crossExamConflicts, setCrossExamConflicts] = useState<
    CrossExamTimetableConflict[]
  >(initialCrossExamConflicts);

  const [orderedIds, setOrderedIds] = useState<string[]>(() =>
    getDisplayOrderedSubjects(initialSubjects).map((s) => s.id)
  );

  const [viewMode, setViewMode] = useState<"subjects" | "timetable">("subjects");
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [subjectDialogOpen, setSubjectDialogOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<ExamSubjectDto | null>(
    null
  );

  const [deleteTarget, setDeleteTarget] = useState<ExamSubjectDto | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();
  const [isReordering, startReorderTransition] = useTransition();

  useEffect(() => {
    const ordered = getDisplayOrderedSubjects(initialSubjects);
    setSubjects(ordered);
    setOrderedIds(ordered.map((s) => s.id));
    setCrossExamConflicts(initialCrossExamConflicts);
  }, [initialSubjects, initialCrossExamConflicts]);

  const isDraft = resultStatus === "DRAFT";
  const canMutate = canManage && !isPortalOnlyView && isDraft;

  const subjectById = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const orderedSubjects = useMemo(() => {
    const mapped = orderedIds
      .map((id) => subjectById.get(id))
      .filter((s): s is ExamSubjectDto => Boolean(s));
    return mapped.length === subjects.length ? mapped : subjects;
  }, [orderedIds, subjectById, subjects]);

  const hasOrderChanges = useMemo(() => {
    if (orderedSubjects.length !== subjects.length) return false;
    return orderedSubjects.some((s, idx) => s.id !== subjects[idx]?.id);
  }, [orderedSubjects, subjects]);

  const summary = useMemo(() => computeSubjectsSummary(subjects), [subjects]);

  const refreshTimetable = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const response = await fetch(
        `/api/erp/exams/${examinationId}/subjects?view=timetable`,
        { method: "GET", cache: "no-store" }
      );
      const json = await response.json();
      if (!response.ok || !json?.ok) {
        setLoadError(
          json?.error?.message ?? "Failed to reload subjects and timetable."
        );
        return;
      }
      const fetchedSubjects = getDisplayOrderedSubjects(
        json.data?.subjects ?? []
      );
      setSubjects(fetchedSubjects);
      setOrderedIds(fetchedSubjects.map((s) => s.id));
      setCrossExamConflicts(json.data?.crossExamConflicts ?? []);
    } catch {
      setLoadError("Network error while refreshing examination subjects.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleMove = (index: number, direction: "up" | "down") => {
    setOrderedIds((prev) => moveSubjectIdInOrder(prev, index, direction));
  };

  const handleResetOrder = () => {
    setOrderedIds(subjects.map((s) => s.id));
  };

  const handleSaveOrder = () => {
    if (!hasOrderChanges || isReordering) return;
    setFeedback(null);
    startReorderTransition(async () => {
      const res = await reorderExamSubjectsAction(examinationId, orderedIds);
      if (!res.ok) {
        setFeedback({
          ok: false,
          message: res.message ?? "Failed to save subject order.",
        });
        return;
      }
      setFeedback({
        ok: true,
        message: res.message ?? "Subject display order saved.",
      });
      await refreshTimetable();
      router.refresh();
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    startDeleteTransition(async () => {
      const res = await deleteExamSubjectAction(examinationId, deleteTarget.id);
      if (!res.ok) {
        setDeleteError(
          res.message ?? "Unable to remove subject from this examination."
        );
        return;
      }
      setDeleteTarget(null);
      setFeedback({
        ok: true,
        message: res.message ?? "Subject deleted.",
      });
      await refreshTimetable();
      router.refresh();
    });
  };

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Total Subjects</span>
            <BookOpen className="h-4 w-4 text-royal-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-navy-900 tabular-nums">
            {summary.totalSubjects}
          </div>
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Total Max Marks</span>
            <Layers className="h-4 w-4 text-royal-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-navy-900 tabular-nums">
            {summary.totalMaxMarks}
          </div>
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Scheduled Exam Days</span>
            <CalendarDays className="h-4 w-4 text-royal-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-navy-900 tabular-nums">
            {summary.scheduledDays}
          </div>
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Total Scheduled Hours</span>
            <Clock className="h-4 w-4 text-royal-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-navy-900 tabular-nums">
            {summary.totalScheduledHoursLabel}
          </div>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {summary.totalScheduledMinutes} total minutes
          </p>
        </div>
      </div>

      {/* Lock Banner when non-DRAFT */}
      {canManage && !isPortalOnlyView && !isDraft && (
        <div
          role="status"
          className="rounded-md border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2.5"
        >
          <Lock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Subjects and timetable modifications are locked because examination{" "}
            <strong>{examCode}</strong> is currently in <strong>{resultStatus}</strong> status.
            Only <strong>DRAFT</strong> examinations allow subject edits or reordering.
          </span>
        </div>
      )}

      {/* Action Feedback */}
      {feedback && (
        <div
          role={feedback.ok ? "status" : "alert"}
          className={
            feedback.ok
              ? "rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900 flex items-start gap-2.5"
              : "rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 flex items-start gap-2.5"
          }
        >
          {feedback.ok ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 flex items-center justify-between gap-3"
        >
          <span>{loadError}</span>
          <Button type="button" size="sm" variant="outline" onClick={refreshTimetable}>
            Retry
          </Button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-1 self-start">
          <button
            type="button"
            onClick={() => setViewMode("subjects")}
            className={
              viewMode === "subjects"
                ? "rounded px-3 py-1.5 text-xs font-semibold bg-navy-900 text-white"
                : "rounded px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-navy-900"
            }
          >
            Subjects ({subjects.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode("timetable")}
            className={
              viewMode === "timetable"
                ? "rounded px-3 py-1.5 text-xs font-semibold bg-navy-900 text-white"
                : "rounded px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-navy-900"
            }
          >
            Chronological Timetable
            {!isPortalOnlyView && crossExamConflicts.length > 0
              ? ` (${crossExamConflicts.length} warning)`
              : ""}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isLoading}
            onClick={refreshTimetable}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          {canManage && !isPortalOnlyView && (
            <Button
              type="button"
              size="sm"
              variant="accent"
              disabled={!canMutate}
              onClick={() => {
                setEditingSubject(null);
                setSubjectDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Add Subject
            </Button>
          )}
        </div>
      </div>

      {/* Main Content */}
      {isLoading && subjects.length === 0 ? (
        <div className="rounded-md border border-slate-200 bg-white p-8 text-center">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-royal-600" />
          <p className="mt-2 text-xs text-slate-500">
            Loading subjects and timetable...
          </p>
        </div>
      ) : viewMode === "timetable" ? (
        <ExamTimetableView
          subjects={subjects}
          crossExamConflicts={crossExamConflicts}
          isPortalOnlyView={isPortalOnlyView}
        />
      ) : subjects.length === 0 ? (
        <div className="rounded-md border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-2">
          <BookOpen className="mx-auto h-7 w-7 text-slate-400" />
          <p className="text-sm font-semibold text-navy-900">
            No Subjects Configured Yet
          </p>
          <p className="text-xs text-slate-600">
            {canMutate
              ? "Add subjects with maximum marks, passing marks, dates, and 24-hour exam timings."
              : "No examination subjects are configured for this examination yet."}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <ExamSubjectTable
            subjects={orderedSubjects}
            crossExamConflicts={crossExamConflicts}
            canManage={canManage && !isPortalOnlyView}
            isDraft={isDraft}
            hasOrderChanges={hasOrderChanges}
            isReordering={isReordering}
            onMove={handleMove}
            onSaveOrder={handleSaveOrder}
            onResetOrder={handleResetOrder}
            onEdit={(subj) => {
              setEditingSubject(subj);
              setSubjectDialogOpen(true);
            }}
            onDelete={(subj) => {
              setDeleteError(null);
              setDeleteTarget(subj);
            }}
          />

          {!isPortalOnlyView && (
            <CrossExamConflictBanner conflicts={crossExamConflicts} />
          )}
        </div>
      )}

      {/* Add / Edit Subject Modal */}
      {canManage && !isPortalOnlyView && (
        <ExamSubjectDialog
          open={subjectDialogOpen}
          onOpenChange={setSubjectDialogOpen}
          examinationId={examinationId}
          examStartDate={examStartDate}
          examEndDate={examEndDate}
          existingSubjects={subjects}
          subjectToEdit={editingSubject}
          onSuccess={async ({ message, warnings }) => {
            setFeedback({ ok: true, message });
            if (warnings.length > 0) {
              setCrossExamConflicts((prev) => {
                const seen = new Set(
                  prev.map((c) => `${c.examinationId}:${c.subjectId}:${c.candidateSubjectId}`)
                );
                const merged = [...prev];
                for (const w of warnings) {
                  const key = `${w.examinationId}:${w.subjectId}:${w.candidateSubjectId}`;
                  if (!seen.has(key)) merged.push(w);
                }
                return merged;
              });
            }
            await refreshTimetable();
            router.refresh();
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => {
          if (!next && !isDeleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Remove Subject {deleteTarget?.subjectCode}?
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to delete{" "}
              <strong>
                {deleteTarget?.subjectCode} — {deleteTarget?.subjectName}
              </strong>{" "}
              from examination {examCode}? Subjects with recorded marks or
              mark-correction history cannot be deleted.
            </DialogDescription>
          </DialogHeader>

          {deleteError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900 flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
              <span>{deleteError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting}
              onClick={() => {
                setDeleteTarget(null);
                setDeleteError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              disabled={isDeleting}
              onClick={handleConfirmDelete}
              className="bg-red-700 hover:bg-red-800"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Confirm Delete"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
