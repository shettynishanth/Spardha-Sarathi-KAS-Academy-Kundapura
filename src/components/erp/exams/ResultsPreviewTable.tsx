"use client";

import { AlertCircle } from "lucide-react";
import type { ExamResultPreviewStudentRowDto } from "@/lib/services/examination-results";
import { formatUtcTimestamp } from "@/components/erp/exams/exam-phase5-utils";
import {
  formatResultPercentage,
  formatResultTotals,
  formatRowStateLabel,
} from "@/components/erp/exams/exam-phase5-results-utils";
import { ExamResultOutcomeBadge } from "@/components/erp/exams/ExamStatusBadges";
import { Badge } from "@/components/ui/badge";

interface ResultsPreviewTableProps {
  items: ExamResultPreviewStudentRowDto[];
}

export function ResultsPreviewTable({ items }: ResultsPreviewTableProps) {
  if (items.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center">
        <p className="text-sm font-medium text-navy-900">
          No student results match the current filter.
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Ensure active student registrations and submitted marks exist or adjust
          the search/outcome filters.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-md border border-slate-200 bg-white shadow-sm">
      <table className="min-w-[1000px] w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-600">
          <tr>
            <th className="px-4 py-3">Student</th>
            <th className="px-3 py-3">Batch</th>
            <th className="px-3 py-3 min-w-[280px]">Subject Breakdown</th>
            <th className="px-3 py-3 text-right">Total Marks</th>
            <th className="px-3 py-3 text-right">Percentage</th>
            <th className="px-3 py-3">Outcome</th>
            <th className="px-4 py-3">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {items.map((row) => (
            <tr
              key={row.registrationId}
              className={
                row.rowState === "BLOCKED_INCOMPLETE"
                  ? "bg-saffron-50/40"
                  : row.rowState === "UPDATED_PREVIEW_UNSAVED"
                  ? "bg-amber-50/30"
                  : "hover:bg-slate-50/70"
              }
            >
              <td className="px-4 py-3 align-top">
                <div className="font-semibold text-navy-900">
                  {row.studentName}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  Adm: <span className="font-mono">{row.admissionNumber}</span>
                  {row.rollNumber ? ` • Roll: ${row.rollNumber}` : ""}
                </div>
              </td>

              <td className="px-3 py-3 align-top text-xs text-slate-700">
                {row.batch ? (
                  <div>
                    <span className="font-mono font-semibold text-navy-900">
                      {row.batch.code}
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      {row.batch.name}
                    </span>
                  </div>
                ) : (
                  <span className="text-slate-400">Course-Wide</span>
                )}
              </td>

              <td className="px-3 py-3 align-top">
                {row.rowState === "BLOCKED_INCOMPLETE" ? (
                  <div className="flex items-center gap-1.5 text-xs text-saffron-700">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{row.blockerMessage}</span>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      {row.subjectBreakdown.map((sub) => (
                        <span
                          key={sub.examSubjectId}
                          title={`${sub.subjectName} (Pass: ${sub.passingMarks}/${sub.maxMarks})`}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                            sub.subjectOutcome === "PASS"
                              ? "border-royal-200 bg-royal-50/70 text-navy-900"
                              : sub.subjectOutcome === "FAIL"
                              ? "border-saffron-200 bg-saffron-50 text-saffron-800"
                              : sub.subjectOutcome === "EXEMPT"
                              ? "border-gold-500/30 bg-gold-100/60 text-gold-600"
                              : "border-slate-200 bg-slate-100 text-slate-700"
                          }`}
                        >
                          <span className="font-mono font-semibold">
                            {sub.subjectCode}:
                          </span>
                          <span>
                            {sub.markStatus === "EVALUATED"
                              ? `${sub.marksObtainedString}/${sub.maxMarks}`
                              : sub.markStatus}
                          </span>
                        </span>
                      ))}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Pass: {row.passedSubjectCount} • Fail:{" "}
                      {row.failedSubjectCount} • Abs: {row.absentSubjectCount}{" "}
                      • Exm: {row.exemptSubjectCount}
                    </div>
                  </div>
                )}
              </td>

              <td className="px-3 py-3 align-top text-right font-semibold text-navy-900 tabular-nums whitespace-nowrap">
                {formatResultTotals(row.totalObtained, row.totalMaxMarks)}
              </td>

              <td className="px-3 py-3 align-top text-right font-semibold text-navy-900 tabular-nums whitespace-nowrap">
                {row.rowState === "BLOCKED_INCOMPLETE"
                  ? "—"
                  : row.outcome === "EXEMPT"
                  ? "N/A (Exempt)"
                  : formatResultPercentage(row.percentage)}
              </td>

              <td className="px-3 py-3 align-top">
                {row.outcome ? (
                  <ExamResultOutcomeBadge outcome={row.outcome} />
                ) : (
                  <Badge variant="neutral">Pending</Badge>
                )}
              </td>

              <td className="px-4 py-3 align-top text-xs">
                <Badge
                  variant={
                    row.rowState === "PERSISTED"
                      ? "royal"
                      : row.rowState === "UNSAVED_PREVIEW"
                      ? "gold"
                      : "saffron"
                  }
                >
                  {formatRowStateLabel(row)}
                </Badge>
                {row.isPersisted && row.calculatedAt && (
                  <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                    {formatUtcTimestamp(row.calculatedAt)}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
