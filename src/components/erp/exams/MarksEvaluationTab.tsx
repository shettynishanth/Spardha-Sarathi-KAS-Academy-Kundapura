"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ClipboardCheck, History, Lock, PencilLine } from "lucide-react";
import type { ExamMarkRosterRowDto } from "@/lib/services/examination-marks";
import type { ExamMarkCorrectionHistoryDto } from "@/lib/services/examination-marks-review";
import type { ExamMarksActorCapabilities } from "@/lib/services/examination-marks-scope";
import type {
  ExamMarksWorkspaceOk,
  ExamMarksWorkspaceResult,
} from "@/components/erp/exams/exam-phase5-utils";
import { CorrectMarkDialog } from "@/components/erp/exams/CorrectMarkDialog";
import { FacultyMarksEntryPanel } from "@/components/erp/exams/FacultyMarksEntryPanel";
import {
  MarkCorrectionHistoryPanel,
  type FocusedMarkHistoryTarget,
} from "@/components/erp/exams/MarkCorrectionHistoryPanel";
import { MarksReviewTab } from "@/components/erp/exams/MarksReviewTab";

type MarksSubView = "entry" | "review" | "history";

interface MarksEvaluationTabProps {
  examinationId: string;
  capabilities: ExamMarksActorCapabilities;
  isPortalOnlyView: boolean;
  initialWorkspace: ExamMarksWorkspaceResult;
  initialCorrectionHistory: ExamMarkCorrectionHistoryDto[];
  subjectTimingsById: Record<
    string,
    { startTime: string; endTime: string; durationMinutes: number }
  >;
}

export function MarksEvaluationTab({
  examinationId,
  capabilities,
  isPortalOnlyView,
  initialWorkspace,
  initialCorrectionHistory,
  subjectTimingsById,
}: MarksEvaluationTabProps) {
  const router = useRouter();
  const [workspaceState, setWorkspaceState] =
    useState<ExamMarksWorkspaceResult>(initialWorkspace);
  const [historyEntries, setHistoryEntries] = useState<
    ExamMarkCorrectionHistoryDto[]
  >(initialCorrectionHistory);
  const [activeSubView, setActiveSubView] = useState<MarksSubView>(() =>
    capabilities.canReviewMarks && !capabilities.canEnterMarks
      ? "review"
      : "entry"
  );
  const [isSwitchingSubject, setIsSwitchingSubject] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [correctionTarget, setCorrectionTarget] =
    useState<ExamMarkRosterRowDto | null>(null);
  const [focusedMarkHistory, setFocusedMarkHistory] =
    useState<FocusedMarkHistoryTarget | null>(null);

  useEffect(() => {
    setWorkspaceState(initialWorkspace);
  }, [initialWorkspace]);

  useEffect(() => {
    setHistoryEntries(initialCorrectionHistory);
  }, [initialCorrectionHistory]);

  const selectedSubject = useMemo(() => {
    if (workspaceState.status !== "OK") return null;
    return (
      workspaceState.subjects.find(
        (s) => s.id === workspaceState.selectedSubjectId
      ) ??
      workspaceState.subjects[0] ??
      null
    );
  }, [workspaceState]);

  if (isPortalOnlyView || !capabilities.canViewMarks) {
    return (
      <div className="rounded-md border border-slate-200 bg-white p-8 text-center space-y-2">
        <Lock className="mx-auto h-6 w-6 text-slate-400" />
        <p className="font-semibold text-navy-900">
          Marks Management Access Restricted
        </p>
        <p className="text-xs text-slate-600">
          Student marks entry, review, and correction tools are available only
          to authorized non-portal academic staff.
        </p>
      </div>
    );
  }

  if (workspaceState.status !== "OK") {
    return (
      <div className="rounded-md border border-saffron-200 bg-saffron-50 p-6 text-sm text-saffron-700 flex items-start gap-2.5">
        <Lock className="h-5 w-5 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">
            {workspaceState.status === "FORBIDDEN"
              ? "Scoped Marks Access Notice"
              : "Examination Marks Unavailable"}
          </p>
          <p className="mt-1 text-xs">
            {workspaceState.status === "FORBIDDEN"
              ? "You do not currently have an assigned batch or subject scope for marks on this examination."
              : "This examination marks workspace could not be found."}
          </p>
        </div>
      </div>
    );
  }

  const okWorkspace: ExamMarksWorkspaceOk = workspaceState;

  const loadWorkspaceSubject = async (examSubjectId?: string) => {
    setIsSwitchingSubject(true);
    setWorkspaceError(null);
    try {
      const qs = examSubjectId
        ? `?examSubjectId=${encodeURIComponent(examSubjectId)}`
        : "";
      const res = await fetch(`/api/erp/exams/${examinationId}/marks${qs}`, {
        method: "GET",
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json?.ok || json?.data?.status !== "OK") {
        throw new Error(
          json?.message ?? "Failed to reload examination marks workspace."
        );
      }
      setWorkspaceState(json.data as ExamMarksWorkspaceResult);
    } catch (err: unknown) {
      setWorkspaceError(
        err instanceof Error
          ? err.message
          : "Failed to reload examination marks workspace."
      );
    } finally {
      setIsSwitchingSubject(false);
    }
  };

  const handleWorkspaceRefreshNeeded = async (examSubjectId?: string) => {
    await loadWorkspaceSubject(examSubjectId);
    router.refresh();
  };

  const handleOpenRowHistory = (row: ExamMarkRosterRowDto) => {
    if (!row.mark || !selectedSubject) return;
    setFocusedMarkHistory({
      markId: row.mark.id,
      examSubjectId: selectedSubject.id,
      studentName: row.studentName,
      admissionNumber: row.admissionNumber,
    });
    setActiveSubView("history");
  };

  const handleInspectSubjectFromReview = async (examSubjectId: string) => {
    await loadWorkspaceSubject(examSubjectId);
    setActiveSubView("entry");
  };

  const showReviewView =
    capabilities.canReviewMarks ||
    capabilities.canCorrectMarks ||
    !capabilities.requiresFacultyAssignmentFilter;

  return (
    <div className="space-y-4">
      {/* Marks & Evaluation Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 p-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveSubView("entry")}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeSubView === "entry"
                ? "bg-white text-navy-900 shadow-sm"
                : "text-slate-600 hover:text-navy-900"
            }`}
          >
            <PencilLine className="h-3.5 w-3.5" />
            Marks Entry
          </button>

          {showReviewView && (
            <button
              type="button"
              onClick={() => setActiveSubView("review")}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeSubView === "review"
                  ? "bg-white text-navy-900 shadow-sm"
                  : "text-slate-600 hover:text-navy-900"
              }`}
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              Review &amp; Workflow
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveSubView("history")}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeSubView === "history"
                ? "bg-white text-navy-900 shadow-sm"
                : "text-slate-600 hover:text-navy-900"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Correction History ({historyEntries.length})
          </button>
        </div>

        <div className="px-2 text-[11px] text-slate-500">
          {capabilities.canCorrectMarks
            ? "Authorized Marks Corrector"
            : capabilities.canReviewMarks
            ? "Examination Reviewer"
            : capabilities.canEnterMarks
            ? "Marks Entry Staff"
            : "Read-Only Marks View"}
        </div>
      </div>

      {workspaceError && (
        <div className="rounded-md border border-saffron-200 bg-saffron-50 px-4 py-3 text-xs text-saffron-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{workspaceError}</span>
        </div>
      )}

      {activeSubView === "entry" && (
        <FacultyMarksEntryPanel
          workspace={okWorkspace}
          subjectTimingsById={subjectTimingsById}
          isSwitchingSubject={isSwitchingSubject}
          onSelectSubject={(subId) => {
            void loadWorkspaceSubject(subId);
          }}
          onWorkspaceRefreshNeeded={handleWorkspaceRefreshNeeded}
          onOpenCorrectionDialog={
            capabilities.canCorrectMarks
              ? (row) => setCorrectionTarget(row)
              : undefined
          }
          onOpenRowHistory={handleOpenRowHistory}
        />
      )}

      {activeSubView === "review" && showReviewView && (
        <MarksReviewTab
          workspace={okWorkspace}
          subjectTimingsById={subjectTimingsById}
          correctionCount={historyEntries.length}
          onInspectSubject={(subId) => {
            void handleInspectSubjectFromReview(subId);
          }}
          onWorkspaceRefreshNeeded={handleWorkspaceRefreshNeeded}
          onOpenCorrectionDialog={(row) => setCorrectionTarget(row)}
          onOpenRowHistory={handleOpenRowHistory}
        />
      )}

      {activeSubView === "history" && (
        <MarkCorrectionHistoryPanel
          examinationId={examinationId}
          subjects={okWorkspace.subjects}
          historyEntries={historyEntries}
          focusedMark={focusedMarkHistory}
          onClearFocusedMark={() => setFocusedMarkHistory(null)}
        />
      )}

      {/* Strictly gated: Correction dialog mounted ONLY for authorized marks correctors */}
      {capabilities.canCorrectMarks && correctionTarget && selectedSubject && (
        <CorrectMarkDialog
          open={correctionTarget !== null}
          onOpenChange={(open) => {
            if (!open) setCorrectionTarget(null);
          }}
          examinationId={examinationId}
          examSubjectId={selectedSubject.id}
          subjectLabel={`${selectedSubject.subjectCode} — ${selectedSubject.subjectName}`}
          subjectMaxMarks={selectedSubject.maxMarks}
          targetRow={correctionTarget}
          onSuccess={() => {
            setCorrectionTarget(null);
            void handleWorkspaceRefreshNeeded(selectedSubject.id);
          }}
        />
      )}
    </div>
  );
}
