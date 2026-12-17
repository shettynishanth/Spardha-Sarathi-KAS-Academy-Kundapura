"use client";

import { Award, CheckCircle2, Lock } from "lucide-react";
import type { PortalExamResultDetailPayload } from "@/lib/services/examination-portal-results";
import { formatUtcTimestamp } from "@/components/erp/exams/exam-phase5-utils";
import {
  formatResultPercentage,
  formatResultTotals,
} from "@/components/erp/exams/exam-phase5-results-utils";
import { ExamResultOutcomeBadge } from "@/components/erp/exams/ExamStatusBadges";
import { Badge } from "@/components/ui/badge";

interface PortalPublishedResultViewProps {
  resultData: PortalExamResultDetailPayload;
}

export function PortalPublishedResultView({
  resultData,
}: PortalPublishedResultViewProps) {
  if (resultData.status !== "OK") {
    return (
      <div className="rounded-md border border-slate-200 bg-white p-8 text-center space-y-2">
        <Lock className="mx-auto h-6 w-6 text-slate-400" />
        <p className="font-semibold text-navy-900">
          Published Result Unavailable
        </p>
        <p className="text-xs text-slate-600">
          Official results appear here only once approved and published for your
          registered examination.
        </p>
      </div>
    );
  }

  const { examination, scorecards } = resultData;

  if (scorecards.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-8 text-center space-y-1">
        <Award className="mx-auto h-6 w-6 text-slate-400" />
        <p className="font-semibold text-navy-900">
          No Published Result Record Found
        </p>
        <p className="text-xs text-slate-600">
          Your registration record is present, but no official calculated result
          has been published for this examination yet.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-royal-200 bg-royal-50/50 px-4 py-3 text-xs text-navy-900 flex items-center gap-2">
        <CheckCircle2 className="h-4 w-4 text-royal-700 shrink-0" />
        <span>
          Official Published Scorecard — Published{" "}
          <strong>{formatUtcTimestamp(examination.publishedAt)}</strong> •{" "}
          {examination.course.title} ({examination.academicYear.code})
        </span>
      </div>

      {scorecards.map((card) => (
        <div
          key={card.resultId}
          className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base font-bold text-navy-900">
                  {card.studentName}
                </h3>
                <ExamResultOutcomeBadge outcome={card.outcome} />
              </div>
              <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                Admission No: <span className="font-mono">{card.admissionNumber}</span>
                {card.rollNumber ? ` • Roll No: ${card.rollNumber}` : ""}
                {card.batch ? ` • Batch: ${card.batch.code} — ${card.batch.name}` : ""}
              </p>
            </div>

            <div className="flex items-center gap-5 text-right tabular-nums">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-500">
                  Total Score
                </div>
                <div className="text-lg font-bold text-navy-900">
                  {formatResultTotals(card.totalObtained, card.totalMaxMarks)}
                </div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-500">
                  Percentage
                </div>
                <div className="text-lg font-bold text-royal-700">
                  {card.outcome === "EXEMPT"
                    ? "N/A"
                    : formatResultPercentage(card.percentage)}
                </div>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded border border-slate-200">
            <table className="min-w-[600px] w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Subject</th>
                  <th className="px-3 py-2.5 text-right">Max Marks</th>
                  <th className="px-3 py-2.5 text-right">Passing Marks</th>
                  <th className="px-3 py-2.5 text-right">Obtained</th>
                  <th className="px-4 py-2.5 text-right">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {card.subjects.map((sub) => (
                  <tr key={sub.examSubjectId}>
                    <td className="px-4 py-2.5">
                      <span className="font-mono text-xs font-semibold text-navy-900 mr-1.5">
                        {sub.subjectCode}
                      </span>
                      <span className="text-navy-900">{sub.subjectName}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right text-xs text-slate-600 tabular-nums">
                      {sub.maxMarks}
                    </td>
                    <td className="px-3 py-2.5 text-right text-xs text-slate-600 tabular-nums">
                      {sub.passingMarks}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-navy-900 tabular-nums">
                      {sub.markStatus === "EVALUATED" && sub.marksObtained !== null
                        ? sub.marksObtained
                        : sub.markStatus}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Badge
                        variant={
                          sub.subjectOutcome === "PASS"
                            ? "royal"
                            : sub.subjectOutcome === "FAIL"
                            ? "saffron"
                            : sub.subjectOutcome === "EXEMPT"
                            ? "gold"
                            : "neutral"
                        }
                      >
                        {sub.subjectOutcome}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
