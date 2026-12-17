"use client";

import { ArrowRight, History } from "lucide-react";
import type { ExamStatusTransitionDto } from "@/lib/services/examination-lifecycle";
import { formatUtcTimestamp } from "@/components/erp/exams/exam-phase5-utils";
import { ExamResultStatusBadge } from "@/components/erp/exams/ExamStatusBadges";

interface ExamStatusTransitionListProps {
  transitions: ExamStatusTransitionDto[];
}

export function ExamStatusTransitionList({
  transitions,
}: ExamStatusTransitionListProps) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
      <div className="flex items-center gap-2">
        <History className="h-4 w-4 text-royal-600" />
        <h2 className="font-display text-base font-bold text-navy-900">
          Immutable Workflow Status Transitions
        </h2>
      </div>

      {transitions.length === 0 ? (
        <p className="text-sm text-slate-500">
          No workflow status transitions recorded yet.
        </p>
      ) : (
        <div className="divide-y divide-slate-100">
          {transitions.map((t) => (
            <div
              key={t.id}
              className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <ExamResultStatusBadge status={t.previousStatus} />
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  <ExamResultStatusBadge status={t.newStatus} />
                  <span className="text-slate-600 ml-1">
                    by <strong className="text-navy-900">{t.actedBy.fullName}</strong> (
                    {t.actedBy.email})
                  </span>
                </div>
                {t.reason && (
                  <p className="text-slate-700">{t.reason}</p>
                )}
              </div>
              <span className="text-slate-400 tabular-nums whitespace-nowrap">
                {formatUtcTimestamp(t.actedAt)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
