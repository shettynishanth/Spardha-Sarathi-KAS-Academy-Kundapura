"use client";

import type { ExamResultStatusValue } from "@/lib/validations/stage4d";
import type { ExamSubjectWorkspaceItem } from "@/lib/services/examination-marks";
import { computeWorkspaceOverallSummary } from "@/components/erp/exams/exam-phase5-utils";
import { ExamResultStatusBadge } from "@/components/erp/exams/ExamStatusBadges";

interface MarksReviewSummaryProps {
  examCode: string;
  examName: string;
  resultStatus: ExamResultStatusValue;
  isActive: boolean;
  subjects: ExamSubjectWorkspaceItem[];
  correctionCount: number;
}

export function MarksReviewSummary({
  examCode,
  examName,
  resultStatus,
  isActive,
  subjects,
  correctionCount,
}: MarksReviewSummaryProps) {
  const stats = computeWorkspaceOverallSummary(subjects);
  const completionPct =
    stats.totalRegisteredSlots > 0
      ? Math.round((stats.totalRecordedSlots / stats.totalRegisteredSlots) * 100)
      : 0;

  return (
    <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-navy-900 bg-slate-100 px-2 py-0.5 rounded">
              {examCode}
            </span>
            <ExamResultStatusBadge status={resultStatus} />
            {!isActive && (
              <span className="rounded-sm bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                INACTIVE
              </span>
            )}
          </div>
          <h3 className="mt-1.5 font-display text-base font-bold text-navy-900">
            {examName} — Marks Review Summary
          </h3>
        </div>

        <div className="text-right tabular-nums">
          <div className="text-xs text-slate-500">Overall Completion</div>
          <div className="text-lg font-bold text-navy-900">
            {stats.totalRecordedSlots} / {stats.totalRegisteredSlots} ({completionPct}
            %)
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">
            Subjects
          </div>
          <div className="text-lg font-bold text-navy-900 tabular-nums">
            {stats.totalSubjects}
          </div>
        </div>
        <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">
            Submitted Subjects
          </div>
          <div className="text-lg font-bold text-royal-700 tabular-nums">
            {stats.submittedSubjects} / {stats.totalSubjects}
          </div>
        </div>
        <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">
            Ready to Submit
          </div>
          <div className="text-lg font-bold text-navy-900 tabular-nums">
            {stats.readySubjects}
          </div>
        </div>
        <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">
            Recorded Marks
          </div>
          <div className="text-lg font-bold text-navy-900 tabular-nums">
            {stats.totalRecordedSlots}
          </div>
        </div>
        <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">
            Missing Marks
          </div>
          <div
            className={`text-lg font-bold tabular-nums ${
              stats.totalMissingSlots > 0 ? "text-saffron-700" : "text-royal-700"
            }`}
          >
            {stats.totalMissingSlots}
          </div>
        </div>
        <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-500">
            Corrections Logged
          </div>
          <div className="text-lg font-bold text-navy-900 tabular-nums">
            {correctionCount}
          </div>
        </div>
      </div>
    </div>
  );
}
