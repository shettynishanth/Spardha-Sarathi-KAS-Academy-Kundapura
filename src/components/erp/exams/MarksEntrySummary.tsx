"use client";

import { AlertTriangle, CheckCircle2, Clock, FileCheck2 } from "lucide-react";
import type { ExamSubjectWorkspaceItem } from "@/lib/services/examination-marks";
import { SubjectProgressBadge } from "@/components/erp/exams/ExamStatusBadges";

interface MarksEntrySummaryProps {
  subject: ExamSubjectWorkspaceItem;
  subjectTiming?: {
    startTime: string;
    endTime: string;
    durationMinutes: number;
  };
  dirtyCount: number;
  hasUnassignedBatchOutstandingMarks: boolean;
  isFacultyRestricted: boolean;
}

export function MarksEntrySummary({
  subject,
  subjectTiming,
  dirtyCount,
  hasUnassignedBatchOutstandingMarks,
  isFacultyRestricted,
}: MarksEntrySummaryProps) {
  const { readiness } = subject;
  const completedCount = Math.max(
    0,
    readiness.registeredCount - readiness.missingCount
  );
  const completionPct =
    readiness.registeredCount > 0
      ? Math.round((completedCount / readiness.registeredCount) * 100)
      : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-navy-900 bg-slate-100 px-2 py-0.5 rounded">
                {subject.subjectCode}
              </span>
              <h3 className="font-display text-base font-bold text-navy-900">
                {subject.subjectName}
              </h3>
              <SubjectProgressBadge status={readiness.progressStatus} />
              {dirtyCount > 0 && (
                <span className="inline-flex items-center rounded-sm border border-saffron-600/30 bg-saffron-50 px-2 py-0.5 text-xs font-semibold text-saffron-700">
                  {dirtyCount} unsaved change(s)
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-600 tabular-nums">
              Exam Date: <strong className="text-navy-900">{subject.examDate}</strong>
              {subjectTiming
                ? ` • ${subjectTiming.startTime}–${subjectTiming.endTime} (${subjectTiming.durationMinutes} min)`
                : ""}
              {" • "}Max Marks:{" "}
              <strong className="text-navy-900">{subject.maxMarks}</strong>
              {" • "}Passing Marks:{" "}
              <strong className="text-navy-900">{subject.passingMarks}</strong>
            </p>
          </div>

          <div className="text-right tabular-nums">
            <div className="text-xs font-medium text-slate-500">Completion</div>
            <div className="text-lg font-bold text-navy-900">
              {completedCount} / {readiness.registeredCount} ({completionPct}%)
            </div>
          </div>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full transition-all duration-300 ${
              readiness.missingCount === 0 && readiness.registeredCount > 0
                ? "bg-royal-600"
                : "bg-saffron-500"
            }`}
            style={{ width: `${completionPct}%` }}
          />
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Registered
            </div>
            <div className="text-base font-bold text-navy-900 tabular-nums">
              {readiness.registeredCount}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Evaluated
            </div>
            <div className="text-base font-bold text-royal-700 tabular-nums">
              {readiness.evaluatedCount}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Absent / Exempt
            </div>
            <div className="text-base font-bold text-navy-900 tabular-nums">
              {readiness.absentCount} / {readiness.exemptCount}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Draft / Submitted
            </div>
            <div className="text-base font-bold text-navy-900 tabular-nums">
              {readiness.draftCount} / {readiness.submittedCount}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Missing Marks
            </div>
            <div
              className={`text-base font-bold tabular-nums ${
                readiness.missingCount > 0 ? "text-saffron-700" : "text-royal-700"
              }`}
            >
              {readiness.missingCount}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Subject Status
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-navy-900">
              {readiness.progressStatus === "SUBMITTED" ? (
                <>
                  <FileCheck2 className="h-3.5 w-3.5 text-royal-600" />
                  <span>Submitted</span>
                </>
              ) : readiness.canSubmitSubject ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-royal-600" />
                  <span>Ready</span>
                </>
              ) : (
                <>
                  <Clock className="h-3.5 w-3.5 text-saffron-600" />
                  <span>Pending</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {isFacultyRestricted && (
        <div className="rounded-md border border-royal-200 bg-royal-50/60 px-4 py-3 text-xs text-navy-900 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-royal-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Batch-Scoped Faculty Marks Access Active
            </p>
            <p className="text-slate-700">
              You are viewing and entering marks only for registered students in
              your assigned batch(es) for this subject.
              {hasUnassignedBatchOutstandingMarks
                ? " Other batches still have pending marks, so examination-level submission must be completed by all assigned faculty or examination administration."
                : ""}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
