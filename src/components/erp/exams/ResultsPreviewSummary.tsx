"use client";

import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import { formatUtcTimestamp } from "@/components/erp/exams/exam-phase5-utils";
import {
  formatResultPercentage,
  type ExamResultsPreviewOk,
} from "@/components/erp/exams/exam-phase5-results-utils";
import {
  ExamResultStatusBadge,
  ResultsCalculationStateBadge,
} from "@/components/erp/exams/ExamStatusBadges";

interface ResultsPreviewSummaryProps {
  preview: ExamResultsPreviewOk;
}

export function ResultsPreviewSummary({ preview }: ResultsPreviewSummaryProps) {
  const {
    examination,
    calculationState,
    canComputePreview,
    isStale,
    staleReasons,
    unexpectedOrphanResults,
    summary,
  } = preview;

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-navy-900 bg-slate-100 px-2 py-0.5 rounded">
                {examination.code}
              </span>
              <ExamResultStatusBadge status={examination.resultStatus} />
              <ResultsCalculationStateBadge state={calculationState} />
            </div>
            <h3 className="mt-1.5 font-display text-base font-bold text-navy-900">
              {examination.name} — Result Calculation &amp; Preview
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {summary.latestCalculatedAt
                ? `Last saved calculation: ${formatUtcTimestamp(summary.latestCalculatedAt)}`
                : "No persistent ExamStudentResult records saved yet."}
            </p>
          </div>

          <div className="text-right tabular-nums">
            <div className="text-xs text-slate-500">Overall Pass Rate</div>
            <div className="text-lg font-bold text-navy-900">
              {formatResultPercentage(summary.passRatePercentage)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Active Registered
            </div>
            <div className="text-lg font-bold text-navy-900 tabular-nums">
              {summary.activeRegisteredCount}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              {calculationState === "CALCULATED_CURRENT"
                ? "Saved Results"
                : "Previewed Rows"}
            </div>
            <div className="text-lg font-bold text-navy-900 tabular-nums">
              {summary.previewableStudentCount} / {summary.activeRegisteredCount}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Pass / Fail
            </div>
            <div className="text-lg font-bold tabular-nums">
              <span className="text-royal-700">{summary.passCount}</span>
              <span className="text-slate-400"> / </span>
              <span className="text-saffron-700">{summary.failCount}</span>
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Absent / Exempt
            </div>
            <div className="text-lg font-bold text-navy-900 tabular-nums">
              {summary.absentCount} / {summary.exemptCount}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Average %
            </div>
            <div className="text-lg font-bold text-navy-900 tabular-nums">
              {formatResultPercentage(summary.averagePercentage)}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-500">
              Highest %
            </div>
            <div className="text-lg font-bold text-royal-700 tabular-nums">
              {formatResultPercentage(summary.highestPercentage)}
            </div>
          </div>
        </div>
      </div>

      {calculationState === "NOT_CALCULATED" && canComputePreview && (
        <div className="rounded-md border border-gold-500/40 bg-gold-100/50 px-4 py-3 text-xs text-navy-900 flex items-start gap-2.5">
          <Info className="h-4 w-4 text-gold-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold">
              Uncalculated Live Preview (Not Yet Saved)
            </p>
            <p className="text-slate-700">
              These totals and outcomes are computed live from current submitted
              marks for review and have not yet been persisted to{" "}
              <span className="font-mono">ExamStudentResult</span>.
            </p>
          </div>
        </div>
      )}

      {calculationState === "CALCULATED_CURRENT" && (
        <div className="rounded-md border border-royal-200 bg-royal-50/60 px-4 py-3 text-xs text-navy-900 flex items-start gap-2.5">
          <CheckCircle2 className="h-4 w-4 text-royal-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Calculated Results Are Current</p>
            <p className="text-slate-700">
              Saved student results match all current submitted marks, subject
              passing configurations, active registrations, and batch scopes.
            </p>
          </div>
        </div>
      )}

      {isStale && (
        <div className="rounded-md border border-saffron-200 bg-saffron-50 px-4 py-3 text-xs text-saffron-800 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-saffron-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Updated Preview – Not Yet Saved (Persisted Results Are Stale)
            </p>
            <p>
              To preserve accuracy, student rows below display freshly
              recomputed live values aligned with current marks rather than old
              saved totals. Recalculate results while examination status is{" "}
              <strong>UNDER_REVIEW</strong> to update saved records.
            </p>
            {staleReasons.length > 0 && (
              <ul className="list-disc pl-4 space-y-0.5 text-saffron-700">
                {staleReasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {unexpectedOrphanResults.length > 0 && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900 flex items-start gap-2.5">
          <ShieldAlert className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Consistency Blocker: Unexpected Result Records Found
            </p>
            <p>
              {unexpectedOrphanResults.length} saved{" "}
              <span className="font-mono">ExamStudentResult</span> row(s) no
              longer belong to an active, non-deleted registered student.
              Recalculation is blocked rather than auto-deleting database
              records:
            </p>
            <ul className="list-disc pl-4 space-y-0.5">
              {unexpectedOrphanResults.slice(0, 5).map((orphan) => (
                <li key={orphan.id}>
                  <span className="font-mono">{orphan.admissionNumber}</span> —{" "}
                  {orphan.studentName} (Reg: {orphan.registrationStatus}
                  {orphan.studentDeleted ? ", Deleted Student" : ""})
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
