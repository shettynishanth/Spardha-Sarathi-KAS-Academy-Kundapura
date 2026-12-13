"use client";

import { AlertTriangle, Calendar, Clock } from "lucide-react";
import type {
  CrossExamTimetableConflict,
  ExamSubjectDto,
} from "@/lib/services/examination-phase4";
import {
  formatMinutesAsHoursLabel,
  groupTimetableByDate,
} from "@/components/erp/exams/exam-phase4-utils";
import { Badge } from "@/components/ui/badge";

interface ExamTimetableViewProps {
  subjects: ExamSubjectDto[];
  crossExamConflicts: CrossExamTimetableConflict[];
  isPortalOnlyView: boolean;
}

export function CrossExamConflictBanner({
  conflicts,
}: {
  conflicts: CrossExamTimetableConflict[];
}) {
  if (conflicts.length === 0) return null;

  return (
    <div
      role="status"
      className="rounded-md border border-amber-300 bg-amber-50 p-4 space-y-2.5"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <h3 className="text-sm font-semibold text-amber-950">
            Advisory Warning: Cross-Examination Timetable Conflicts ({conflicts.length})
          </h3>
          <p className="text-xs text-amber-900 mt-0.5">
            These non-blocking notices highlight overlapping schedules with other active
            examinations sharing the same course or batch in this branch. Subjects are still
            saved, but please review to prevent student or room clashes.
          </p>
        </div>
      </div>

      <ul className="space-y-1.5 pl-6 list-disc text-xs text-amber-950">
        {conflicts.map((c, idx) => (
          <li key={`${c.examinationId}-${c.subjectId}-${c.candidateSubjectId ?? idx}`}>
            <strong className="tabular-nums">
              {c.candidateSubjectCode ? `${c.candidateSubjectCode} clashes with ` : ""}
              {c.examinationCode} ({c.subjectCode} — {c.subjectName})
            </strong>{" "}
            on <span className="tabular-nums">{c.examDate}</span> ({c.startTime} – {c.endTime})
            {c.batchCode ? ` • Batch ${c.batchCode}` : " • Course-Wide"}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ExamTimetableView({
  subjects,
  crossExamConflicts,
  isPortalOnlyView,
}: ExamTimetableViewProps) {
  const dayGroups = groupTimetableByDate(subjects);

  if (subjects.length === 0) {
    return (
      <div className="space-y-4">
        {!isPortalOnlyView && <CrossExamConflictBanner conflicts={crossExamConflicts} />}
        <div className="rounded-md border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center">
          <Calendar className="mx-auto h-7 w-7 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-navy-900">
            No Examination Timetable Scheduled
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Add subjects with dates and 24-hour time slots to generate the examination timetable.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {!isPortalOnlyView && <CrossExamConflictBanner conflicts={crossExamConflicts} />}

      <div className="space-y-4">
        {dayGroups.map((group) => (
          <div
            key={group.examDate}
            className="rounded-md border border-slate-200 bg-white shadow-sm overflow-hidden"
          >
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-royal-600" />
                <span className="font-display text-sm font-bold text-navy-900 tabular-nums">
                  {group.examDate}
                </span>
              </div>
              <Badge variant="neutral">
                {group.subjects.length} paper{group.subjects.length === 1 ? "" : "s"}
              </Badge>
            </div>

            <div className="divide-y divide-slate-100">
              {group.subjects.map((subject) => (
                <div
                  key={subject.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="navyOutline">{subject.subjectCode}</Badge>
                      <span className="text-sm font-semibold text-navy-900">
                        {subject.subjectName}
                      </span>
                    </div>
                    {subject.instructions && (
                      <p className="text-xs text-slate-600">
                        {subject.instructions}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 tabular-nums shrink-0">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-navy-900">
                      <Clock className="h-3.5 w-3.5 text-royal-600" />
                      {subject.startTime} – {subject.endTime}
                    </span>
                    <span className="text-slate-500">
                      ({formatMinutesAsHoursLabel(subject.durationMinutes)})
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-navy-900">
                      Pass {subject.passingMarks} / {subject.maxMarks}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
