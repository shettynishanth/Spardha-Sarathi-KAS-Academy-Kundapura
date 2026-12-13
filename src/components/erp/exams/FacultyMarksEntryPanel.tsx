"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  Save,
  Search,
  Send,
} from "lucide-react";
import { saveDraftExamMarksAction } from "@/app/erp/exams/actions";
import type { ExamMarkRosterRowDto } from "@/lib/services/examination-marks";
import type { ExamMarkStatusValue } from "@/lib/validations/stage4d-phase5";
import {
  buildDirtyDraftEntries,
  buildDraftRowStateMap,
  filterMarksRosterRows,
  isDraftRowDirty,
  isMarksWorkflowLockedReadOnly,
  type DraftMarkRowState,
  type ExamMarksWorkspaceOk,
  type MarksRosterFilterStatus,
} from "@/components/erp/exams/exam-phase5-utils";
import { MarksEntrySummary } from "@/components/erp/exams/MarksEntrySummary";
import { MarksEntryTable } from "@/components/erp/exams/MarksEntryTable";
import {
  MarksSubmitDialog,
  type MarksSubmitDialogMode,
} from "@/components/erp/exams/MarksSubmitDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type { ExamMarksWorkspaceOk };

interface FacultyMarksEntryPanelProps {
  workspace: ExamMarksWorkspaceOk;
  subjectTimingsById: Record<
    string,
    { startTime: string; endTime: string; durationMinutes: number }
  >;
  isSwitchingSubject: boolean;
  onSelectSubject: (examSubjectId: string) => void;
  onWorkspaceRefreshNeeded: (
    examSubjectId?: string,
    feedbackMessage?: string
  ) => Promise<void> | void;
  onOpenCorrectionDialog?: (row: ExamMarkRosterRowDto) => void;
  onOpenRowHistory?: (row: ExamMarkRosterRowDto) => void;
}

export function FacultyMarksEntryPanel({
  workspace,
  subjectTimingsById,
  isSwitchingSubject,
  onSelectSubject,
  onWorkspaceRefreshNeeded,
  onOpenCorrectionDialog,
  onOpenRowHistory,
}: FacultyMarksEntryPanelProps) {
  const selectedSubject = useMemo(
    () =>
      workspace.subjects.find((s) => s.id === workspace.selectedSubjectId) ??
      workspace.subjects[0] ??
      null,
    [workspace.subjects, workspace.selectedSubjectId]
  );

  const [rowStates, setRowStates] = useState<Record<string, DraftMarkRowState>>(
    () => buildDraftRowStateMap(workspace.roster)
  );
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<MarksRosterFilterStatus>("ALL");
  const [batchFilter, setBatchFilter] = useState<string>("ALL");

  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [submitDialogMode, setSubmitDialogMode] =
    useState<MarksSubmitDialogMode | null>(null);
  const [isSavingDraft, startSaveTransition] = useTransition();

  useEffect(() => {
    setRowStates(buildDraftRowStateMap(workspace.roster));
    setRowErrors({});
  }, [workspace.roster, workspace.selectedSubjectId]);

  const dirtyCount = useMemo(
    () =>
      Object.values(rowStates).filter((state) => isDraftRowDirty(state)).length,
    [rowStates]
  );

  const batchOptions = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const row of workspace.roster) {
      if (row.batch && !map.has(row.batch.id)) {
        map.set(row.batch.id, row.batch);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.code.localeCompare(b.code)
    );
  }, [workspace.roster]);

  const filteredRoster = useMemo(
    () =>
      filterMarksRosterRows(workspace.roster, rowStates, {
        search: searchQuery,
        status: statusFilter,
        batchId: batchFilter,
      }),
    [workspace.roster, rowStates, searchQuery, statusFilter, batchFilter]
  );

  const resultStatus = workspace.examination.resultStatus;
  const isWorkflowLocked = isMarksWorkflowLockedReadOnly(resultStatus);
  const canEditDrafts =
    workspace.capabilities.canEnterMarks &&
    !workspace.capabilities.isPortalOnlyView &&
    workspace.examination.isActive &&
    resultStatus === "DRAFT" &&
    Boolean(selectedSubject?.facultyAllowed);

  const canSubmitSelectedSubject =
    canEditDrafts &&
    Boolean(selectedSubject?.readiness.canSubmitSubject) &&
    dirtyCount === 0 &&
    !isSavingDraft;

  const canSubmitWholeExam =
    workspace.capabilities.canEnterMarks &&
    !workspace.capabilities.isPortalOnlyView &&
    workspace.examination.isActive &&
    resultStatus === "DRAFT" &&
    workspace.canSubmitExamination &&
    dirtyCount === 0 &&
    !isSavingDraft;

  const handleStatusChange = (
    registrationId: string,
    status: ExamMarkStatusValue
  ) => {
    setRowStates((prev) => {
      const current = prev[registrationId];
      if (!current) return prev;
      return {
        ...prev,
        [registrationId]: {
          ...current,
          status,
          marksInput: status === "EVALUATED" ? current.marksInput : "",
        },
      };
    });
    setRowErrors((prev) => {
      if (!prev[registrationId]) return prev;
      const next = { ...prev };
      delete next[registrationId];
      return next;
    });
  };

  const handleMarksInputChange = (registrationId: string, marksInput: string) => {
    setRowStates((prev) => {
      const current = prev[registrationId];
      if (!current) return prev;
      return {
        ...prev,
        [registrationId]: {
          ...current,
          marksInput,
        },
      };
    });
    setRowErrors((prev) => {
      if (!prev[registrationId]) return prev;
      const next = { ...prev };
      delete next[registrationId];
      return next;
    });
  };

  const handleRemarksInputChange = (
    registrationId: string,
    remarksInput: string
  ) => {
    setRowStates((prev) => {
      const current = prev[registrationId];
      if (!current) return prev;
      return {
        ...prev,
        [registrationId]: {
          ...current,
          remarksInput,
        },
      };
    });
  };

  const handleResetRow = (registrationId: string) => {
    const initial = buildDraftRowStateMap(workspace.roster)[registrationId];
    if (!initial) return;
    setRowStates((prev) => ({
      ...prev,
      [registrationId]: initial,
    }));
    setRowErrors((prev) => {
      const next = { ...prev };
      delete next[registrationId];
      return next;
    });
  };

  const handleSaveDrafts = () => {
    if (!selectedSubject) return;
    setFeedback(null);

    const built = buildDirtyDraftEntries(
      workspace.roster,
      rowStates,
      selectedSubject.maxMarks
    );
    if (!built.ok) {
      setRowErrors(built.errorsByRegId);
      setFeedback({ ok: false, message: built.message });
      return;
    }

    setRowErrors({});
    startSaveTransition(async () => {
      const res = await saveDraftExamMarksAction({
        examinationId: workspace.examination.id,
        examSubjectId: selectedSubject.id,
        entries: built.entries,
      });

      if (!res.ok) {
        setFeedback({
          ok: false,
          message: res.message ?? "Failed to save draft examination marks.",
        });
        return;
      }

      const successMessage =
        res.message ??
        `Saved draft marks for '${selectedSubject.subjectCode}'.`;
      setFeedback({ ok: true, message: successMessage });
      await onWorkspaceRefreshNeeded(selectedSubject.id, successMessage);
    });
  };

  if (workspace.subjects.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-slate-300 bg-white p-8 text-center">
        <p className="font-semibold text-navy-900">
          No subjects configured for this examination.
        </p>
        <p className="mt-1 text-xs text-slate-600">
          Add at least one subject in the Subjects &amp; Timetable tab before
          entering marks.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Subject Selector & Action Toolbar */}
      <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="w-full sm:w-auto sm:min-w-[300px] space-y-1">
            <label
              htmlFor="marks-subject-selector"
              className="text-xs font-semibold uppercase tracking-wider text-slate-500"
            >
              Examination Subject
            </label>
            <select
              id="marks-subject-selector"
              value={selectedSubject?.id ?? ""}
              disabled={isSwitchingSubject}
              onChange={(e) => {
                setFeedback(null);
                onSelectSubject(e.target.value);
              }}
              className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-navy-900 focus:border-royal-600 focus:outline-none"
            >
              {workspace.subjects.map((sub) => (
                <option key={sub.id} value={sub.id} disabled={!sub.facultyAllowed}>
                  {sub.subjectCode} — {sub.subjectName} (Max {sub.maxMarks})
                  {!sub.facultyAllowed ? " [Not Assigned]" : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {workspace.capabilities.canEnterMarks && (
              <>
                <Button
                  type="button"
                  variant="default"
                  disabled={!canEditDrafts || dirtyCount === 0 || isSavingDraft}
                  onClick={handleSaveDrafts}
                >
                  {isSavingDraft ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="mr-2 h-4 w-4" />
                  )}
                  Save Draft Marks{dirtyCount > 0 ? ` (${dirtyCount})` : ""}
                </Button>

                <Button
                  type="button"
                  variant="royal"
                  disabled={!canSubmitSelectedSubject}
                  onClick={() => setSubmitDialogMode("subject")}
                >
                  <Send className="mr-2 h-4 w-4" />
                  Submit Subject Marks
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={!canSubmitWholeExam}
                  onClick={() => setSubmitDialogMode("examination")}
                >
                  Submit Exam for Review
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Workflow lock / readiness explanation banners */}
        {!workspace.examination.isActive && (
          <div className="rounded border border-saffron-200 bg-saffron-50 px-3 py-2 text-xs text-saffron-700 flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              This examination is currently inactive. Marks entry and submissions
              are locked.
            </span>
          </div>
        )}

        {resultStatus !== "DRAFT" && (
          <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 text-navy-900 shrink-0" />
            <span>
              {resultStatus === "RETURNED_FOR_CORRECTION"
                ? "Examination was returned for correction. Regular draft marks entry stays locked for faculty; authorized correctors must update submitted marks with a reason and resubmit."
                : isWorkflowLocked
                ? `Examination is '${resultStatus}'. All mark entries and corrections are permanently locked.`
                : `Examination is '${resultStatus}'. Draft marks entry is locked; use authorized correction if edits are required.`}
            </span>
          </div>
        )}

        {resultStatus === "DRAFT" &&
          selectedSubject &&
          selectedSubject.readiness.progressStatus !== "SUBMITTED" &&
          !selectedSubject.readiness.canSubmitSubject && (
            <div className="text-xs text-slate-600">
              Subject submission requirement:{" "}
              {selectedSubject.readiness.reason ??
                `Complete all ${selectedSubject.readiness.missingCount} missing mark(s) before submitting.`}
            </div>
          )}

        {resultStatus === "DRAFT" &&
          workspace.capabilities.canEnterMarks &&
          !workspace.canSubmitExamination &&
          workspace.examSubmissionBlockReason && (
            <div className="text-xs text-slate-500">
              Examination submission status: {workspace.examSubmissionBlockReason}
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

      {selectedSubject && (
        <MarksEntrySummary
          subject={selectedSubject}
          subjectTiming={subjectTimingsById[selectedSubject.id]}
          dirtyCount={dirtyCount}
          hasUnassignedBatchOutstandingMarks={
            workspace.facultyScope.hasUnassignedBatchOutstandingMarks
          }
          isFacultyRestricted={workspace.facultyScope.isFacultyRestricted}
        />
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-white p-3 shadow-sm">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="text"
            placeholder="Search by student name, admission #, or roll #..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>

        <select
          aria-label="Filter marks by status"
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as MarksRosterFilterStatus)
          }
          className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-navy-900 focus:border-royal-600 focus:outline-none"
        >
          <option value="ALL">All Candidates ({workspace.roster.length})</option>
          <option value="MISSING">Missing Only</option>
          <option value="DRAFT">Saved Draft</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="EVALUATED">Evaluated</option>
          <option value="ABSENT">Absent</option>
          <option value="EXEMPT">Exempt</option>
        </select>

        {batchOptions.length > 1 && (
          <select
            aria-label="Filter marks by batch"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-navy-900 focus:border-royal-600 focus:outline-none"
          >
            <option value="ALL">All Batches</option>
            {batchOptions.map((batch) => (
              <option key={batch.id} value={batch.id}>
                {batch.code} — {batch.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {isSwitchingSubject ? (
        <div className="rounded-md border border-slate-200 bg-white p-10 text-center text-sm text-slate-600 flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-royal-600" />
          <span>Loading subject marks roster...</span>
        </div>
      ) : (
        selectedSubject && (
          <MarksEntryTable
            roster={filteredRoster}
            rowStates={rowStates}
            rowErrors={rowErrors}
            subjectMaxMarks={selectedSubject.maxMarks}
            passingMarks={selectedSubject.passingMarks}
            canEditDrafts={canEditDrafts}
            canCorrectMarks={workspace.capabilities.canCorrectMarks}
            isWorkflowLocked={isWorkflowLocked}
            onStatusChange={handleStatusChange}
            onMarksInputChange={handleMarksInputChange}
            onRemarksInputChange={handleRemarksInputChange}
            onResetRow={handleResetRow}
            onCorrectMarkClick={onOpenCorrectionDialog}
            onViewMarkHistoryClick={onOpenRowHistory}
          />
        )
      )}

      {submitDialogMode && selectedSubject && (
        <MarksSubmitDialog
          open={submitDialogMode !== null}
          onOpenChange={(open) => {
            if (!open) setSubmitDialogMode(null);
          }}
          mode={submitDialogMode}
          examinationId={workspace.examination.id}
          examCode={workspace.examination.code}
          examSubjectId={selectedSubject.id}
          subjectLabel={`${selectedSubject.subjectCode} — ${selectedSubject.subjectName}`}
          registeredCount={selectedSubject.readiness.registeredCount}
          subjectCount={workspace.subjects.length}
          onSuccess={(message) => {
            setFeedback({ ok: true, message });
            void onWorkspaceRefreshNeeded(selectedSubject.id, message);
          }}
        />
      )}
    </div>
  );
}
