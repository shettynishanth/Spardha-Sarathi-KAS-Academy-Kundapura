"use client";

import { Eye } from "lucide-react";
import type { ExamSubjectWorkspaceItem } from "@/lib/services/examination-marks";
import { SubjectProgressBadge } from "@/components/erp/exams/ExamStatusBadges";
import { Button } from "@/components/ui/button";

interface MarksSubjectReviewTableProps {
  subjects: ExamSubjectWorkspaceItem[];
  selectedSubjectId: string | null;
  subjectTimingsById: Record<
    string,
    { startTime: string; endTime: string; durationMinutes: number }
  >;
  onInspectSubject: (examSubjectId: string) => void;
}

export function MarksSubjectReviewTable({
  subjects,
  selectedSubjectId,
  subjectTimingsById,
  onInspectSubject,
}: MarksSubjectReviewTableProps) {
  if (subjects.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600">
        No examination subjects configured yet.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-md border border-slate-200 bg-white shadow-sm">
      <table className="min-w-[820px] w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-600">
          <tr>
            <th className="px-4 py-3">Subject</th>
            <th className="px-3 py-3">Schedule</th>
            <th className="px-3 py-3 text-right">Max / Pass</th>
            <th className="px-3 py-3 text-right">Registered</th>
            <th className="px-3 py-3 text-right">Evaluated</th>
            <th className="px-3 py-3 text-right">Absent / Exempt</th>
            <th className="px-3 py-3 text-right">Missing</th>
            <th className="px-3 py-3">Status</th>
            <th className="px-4 py-3 text-right">Inspect</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {subjects.map((sub) => {
            const timing = subjectTimingsById[sub.id];
            const isSelected = sub.id === selectedSubjectId;

            return (
              <tr
                key={sub.id}
                className={
                  isSelected ? "bg-royal-50/40" : "hover:bg-slate-50/70"
                }
              >
                <td className="px-4 py-3">
                  <div className="font-mono text-xs font-semibold text-navy-900">
                    {sub.subjectCode}
                  </div>
                  <div className="text-sm font-medium text-navy-900">
                    {sub.subjectName}
                  </div>
                </td>
                <td className="px-3 py-3 text-xs text-slate-600 tabular-nums">
                  <div>{sub.examDate}</div>
                  {timing && (
                    <div className="text-[11px] text-slate-500">
                      {timing.startTime}–{timing.endTime}
                    </div>
                  )}
                </td>
                <td className="px-3 py-3 text-right text-xs text-navy-900 tabular-nums">
                  {sub.maxMarks} / {sub.passingMarks}
                </td>
                <td className="px-3 py-3 text-right text-xs font-semibold text-navy-900 tabular-nums">
                  {sub.readiness.registeredCount}
                </td>
                <td className="px-3 py-3 text-right text-xs font-semibold text-royal-700 tabular-nums">
                  {sub.readiness.evaluatedCount}
                </td>
                <td className="px-3 py-3 text-right text-xs text-slate-700 tabular-nums">
                  {sub.readiness.absentCount} / {sub.readiness.exemptCount}
                </td>
                <td
                  className={`px-3 py-3 text-right text-xs font-bold tabular-nums ${
                    sub.readiness.missingCount > 0
                      ? "text-saffron-700"
                      : "text-royal-700"
                  }`}
                >
                  {sub.readiness.missingCount}
                </td>
                <td className="px-3 py-3">
                  <SubjectProgressBadge status={sub.readiness.progressStatus} />
                </td>
                <td className="px-4 py-3 text-right">
                  <Button
                    type="button"
                    variant={isSelected ? "royal" : "outline"}
                    size="sm"
                    disabled={!sub.facultyAllowed}
                    onClick={() => onInspectSubject(sub.id)}
                  >
                    <Eye className="mr-1.5 h-3.5 w-3.5" />
                    {isSelected ? "Selected" : "Inspect"}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
