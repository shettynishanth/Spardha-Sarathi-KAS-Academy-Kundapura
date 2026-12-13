"use client";

import { useState, useTransition } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  History,
  Loader2,
  Lock,
  PencilLine,
  RotateCcw,
  Send,
} from "lucide-react";
import { startExaminationMarksReviewAction } from "@/app/erp/exams/actions";
import type { ExamMarkRosterRowDto } from "@/lib/services/examination-marks";
import {
  evaluateResubmitReturnedMarksPolicy,
  evaluateReturnForCorrectionPolicy,
  evaluateStartMarksReviewPolicy,
} from "@/lib/services/examination-marks-scope";
import type { ExamMarksWorkspaceOk } from "@/components/erp/exams/FacultyMarksEntryPanel";
import {
  formatMarkDisplayValue,
  formatUtcTimestamp,
  isMarksWorkflowLockedReadOnly,
  isRosterRowMissingMark,
} from "@/components/erp/exams/exam-phase5-utils";
import { ExamMarkStatusBadge } from "@/components/erp/exams/ExamStatusBadges";
import { MarksReviewSummary } from "@/components/erp/exams/MarksReviewSummary";
import { MarksSubmitDialog } from "@/components/erp/exams/MarksSubmitDialog";
import { MarksSubjectReviewTable } from "@/components/erp/exams/MarksSubjectReviewTable";
import { ReturnMarksForCorrectionDialog } from "@/components/erp/exams/ReturnMarksForCorrectionDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface MarksReviewTabProps {
  workspace: ExamMarksWorkspaceOk;
  subjectTimingsById: Record<
    string,
    { startTime: string; endTime: string; durationMinutes: number }
  >;
  correctionCount: number;
  onInspectSubject: (examSubjectId: string) => void;
  onWorkspaceRefreshNeeded: (
    examSubjectId?: string,
    feedbackMessage?: string
  ) => Promise<void> | void;
  onOpenCorrectionDialog: (row: ExamMarkRosterRowDto) => void;
  onOpenRowHistory: (row: ExamMarkRosterRowDto) => void;
}

export function MarksReviewTab({
  workspace,
  subjectTimingsById,
  correctionCount,
  onInspectSubject,
  onWorkspaceRefreshNeeded,
  onOpenCorrectionDialog,
  onOpenRowHistory,
}: MarksReviewTabProps) {
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [resubmitDialogOpen, setResubmitDialogOpen] = useState(false);
  const [isStartingReview, startReviewTransition] = useTransition();

  const { examination, capabilities, subjects, selectedSubjectId, roster } =
    workspace;
  const selectedSubject =
    subjects.find((s) => s.id === selectedSubjectId) ?? subjects[0] ?? null;

  const isWorkflowLocked = isMarksWorkflowLockedReadOnly(
    examination.resultStatus
  );

  const startReviewPolicy = evaluateStartMarksReviewPolicy({
    resultStatus: examination.resultStatus,
    capabilities,
  });
  const returnPolicy = evaluateReturnForCorrectionPolicy({
    resultStatus: examination.resultStatus,
    capabilities,
    reason: "valid placeholder",
  });
  const resubmitPolicy = evaluateResubmitReturnedMarksPolicy({
    resultStatus: examination.resultStatus,
    isActive: examination.isActive,
    capabilities,
    subjects: subjects.map((s) => ({
      subjectId: s.id,
      subjectCode: s.subjectCode,
      readiness: s.readiness,
    })),
    hasUnassignedBatchOutstandingMarks:
      workspace.facultyScope.hasUnassignedBatchOutstandingMarks,
  });

  const handleStartReview = () => {
    setFeedback(null);
    startReviewTransition(async () => {
      const res = await startExaminationMarksReviewAction(examination.id);
      if (!res.ok) {
        setFeedback({
          ok: false,
          message: res.message ?? "Failed to start examination marks review.",
        });
        return;
      }
      const successMessage =
        res.message ??
        `Examination '${examination.code}' is now under review.`;
      setFeedback({ ok: true, message: successMessage });
      await onWorkspaceRefreshNeeded(selectedSubject?.id, successMessage);
    });
  };

  return (
    <div className="space-y-4">
      <MarksReviewSummary
        examCode={examination.code}
        examName={examination.name}
        resultStatus={examination.resultStatus}
        isActive={examination.isActive}
        subjects={subjects}
        correctionCount={correctionCount}
      />

      {/* Workflow Action Governance Bar */}
      <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="font-display text-sm font-bold text-navy-900">
              Review &amp; Correction Workflow Controls
            </h4>
            <p className="text-xs text-slate-600">
              {examination.resultStatus === "DRAFT"
                ? "Marks are still in draft/submission preparation. Once examination marks are submitted, reviewers may start verification."
                : examination.resultStatus === "MARKS_SUBMITTED"
                ? "Marks have been submitted. Reviewers can start formal review or return marks for correction."
                : examination.resultStatus === "UNDER_REVIEW"
                ? "Marks are currently under review. Reviewers may return the examination for correction, and authorized correctors may adjust submitted marks with reasons."
                : examination.resultStatus === "RETURNED_FOR_CORRECTION"
                ? "Returned for correction. Only authorized correctors can update submitted marks with a reason and resubmit for review."
                : `Workflow status is ${examination.resultStatus}. Marks and corrections are permanently locked. Result approval and publication belong to Stage 4D Phase 6.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {capabilities.canReviewMarks &&
              examination.resultStatus === "MARKS_SUBMITTED" && (
                <Button
                  type="button"
                  variant="royal"
                  disabled={
                    !examination.isActive ||
                    !startReviewPolicy.allowed ||
                    isStartingReview
                  }
                  onClick={handleStartReview}
                >
                  {isStartingReview ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <ClipboardCheck className="mr-2 h-4 w-4" />
                  )}
                  Start Review
                </Button>
              )}

            {capabilities.canReviewMarks &&
              (examination.resultStatus === "MARKS_SUBMITTED" ||
                examination.resultStatus === "UNDER_REVIEW") && (
                <Button
                  type="button"
                  variant="accent"
                  disabled={!examination.isActive || !returnPolicy.allowed}
                  onClick={() => setReturnDialogOpen(true)}
                >
                  <RotateCcw className="mr-2 h-4 w-4" />
                  Return for Correction
                </Button>
              )}

            {capabilities.canCorrectMarks &&
              examination.resultStatus === "RETURNED_FOR_CORRECTION" && (
                <Button
                  type="button"
                  variant="royal"
                  disabled={!examination.isActive || !resubmitPolicy.allowed}
                  onClick={() => setResubmitDialogOpen(true)}
                >
                  <Send className="mr-2 h-4 w-4" />
                  Resubmit Marks for Review
                </Button>
              )}

            {isWorkflowLocked && (
              <span className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
                <Lock className="h-3.5 w-3.5" />
                Locked ({examination.resultStatus})
              </span>
            )}
          </div>
        </div>

        {examination.resultStatus === "RETURNED_FOR_CORRECTION" &&
          capabilities.canCorrectMarks &&
          !resubmitPolicy.allowed &&
          resubmitPolicy.reason && (
            <div className="text-xs text-saffron-700">
              Resubmission check: {resubmitPolicy.reason}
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

      <div className="space-y-2">
        <h4 className="font-display text-sm font-bold text-navy-900">
          Subject-Wise Marks Completion
        </h4>
        <MarksSubjectReviewTable
          subjects={subjects}
          selectedSubjectId={selectedSubject?.id ?? null}
          subjectTimingsById={subjectTimingsById}
          onInspectSubject={onInspectSubject}
        />
      </div>

      {selectedSubject && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-sm font-bold text-navy-900">
              Student Marks Overview — {selectedSubject.subjectCode} (
              {selectedSubject.subjectName})
            </h4>
            <span className="text-xs text-slate-500 tabular-nums">
              {roster.length} candidate(s) • Missing:{" "}
              {selectedSubject.readiness.missingCount}
            </span>
          </div>

          <div className="overflow-x-auto rounded-md border border-slate-200 bg-white shadow-sm">
            <table className="min-w-[820px] w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-3 py-3">Batch</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Score</th>
                  <th className="px-3 py-3">State</th>
                  <th className="px-3 py-3">Updated</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {roster.map((row) => {
                  const isMissing = isRosterRowMissingMark(row);
                  const isSubmitted = Boolean(row.mark && !row.mark.isDraft);

                  return (
                    <tr
                      key={row.registrationId}
                      className={isMissing ? "bg-amber-50/30" : "hover:bg-slate-50/70"}
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-navy-900">
                          {row.studentName}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {row.admissionNumber}
                          {row.rollNumber ? ` • Roll: ${row.rollNumber}` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700">
                        {row.batch ? row.batch.code : "Unassigned"}
                      </td>
                      <td className="px-3 py-3">
                        {row.mark ? (
                          <ExamMarkStatusBadge status={row.mark.status} />
                        ) : (
                          <Badge variant="neutral">Not Entered</Badge>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs font-semibold text-navy-900 tabular-nums">
                        {row.mark
                          ? formatMarkDisplayValue(
                              row.mark.status,
                              row.mark.marksObtained,
                              selectedSubject.maxMarks
                            )
                          : "Missing"}
                      </td>
                      <td className="px-3 py-3">
                        {isSubmitted ? (
                          <Badge variant="royal">Submitted</Badge>
                        ) : row.mark ? (
                          <Badge variant="gold">Draft</Badge>
                        ) : (
                          <Badge variant="saffron">Missing</Badge>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-500 tabular-nums">
                        {row.mark
                          ? formatUtcTimestamp(row.mark.updatedAt)
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          {isSubmitted &&
                            capabilities.canCorrectMarks &&
                            !isWorkflowLocked && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => onOpenCorrectionDialog(row)}
                              >
                                <PencilLine className="mr-1.5 h-3.5 w-3.5" />
                                Correct
                              </Button>
                            )}
                          {row.mark && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => onOpenRowHistory(row)}
                            >
                              <History className="mr-1.5 h-3.5 w-3.5" />
                              History
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {returnDialogOpen && (
        <ReturnMarksForCorrectionDialog
          open={returnDialogOpen}
          onOpenChange={setReturnDialogOpen}
          examinationId={examination.id}
          examCode={examination.code}
          onSuccess={(message) => {
            setFeedback({ ok: true, message });
            void onWorkspaceRefreshNeeded(selectedSubject?.id, message);
          }}
        />
      )}

      {resubmitDialogOpen && (
        <MarksSubmitDialog
          open={resubmitDialogOpen}
          onOpenChange={setResubmitDialogOpen}
          mode="resubmit"
          examinationId={examination.id}
          examCode={examination.code}
          subjectCount={subjects.length}
          onSuccess={(message) => {
            setFeedback({ ok: true, message });
            void onWorkspaceRefreshNeeded(selectedSubject?.id, message);
          }}
        />
      )}
    </div>
  );
}
