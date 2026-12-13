"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Pencil,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import type {
  CrossExamTimetableConflict,
  ExamSubjectDto,
} from "@/lib/services/examination-phase4";
import { indexConflictsBySubjectId } from "@/components/erp/exams/exam-phase4-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface ExamSubjectTableProps {
  subjects: ExamSubjectDto[];
  crossExamConflicts: CrossExamTimetableConflict[];
  canManage: boolean;
  isDraft: boolean;
  hasOrderChanges: boolean;
  isReordering: boolean;
  onMove: (index: number, direction: "up" | "down") => void;
  onSaveOrder: () => void;
  onResetOrder: () => void;
  onEdit: (subject: ExamSubjectDto) => void;
  onDelete: (subject: ExamSubjectDto) => void;
}

export function ExamSubjectTable({
  subjects,
  crossExamConflicts,
  canManage,
  isDraft,
  hasOrderChanges,
  isReordering,
  onMove,
  onSaveOrder,
  onResetOrder,
  onEdit,
  onDelete,
}: ExamSubjectTableProps) {
  const conflictsBySubjectId = indexConflictsBySubjectId(crossExamConflicts);
  const canMutate = canManage && isDraft;

  return (
    <div className="space-y-3">
      {canMutate && hasOrderChanges && (
        <div
          role="status"
          className="rounded-md border border-royal-200 bg-royal-50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-xs font-medium text-navy-900">
            Subject display order has unsaved changes. Save order to persist changes.
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isReordering}
              onClick={onResetOrder}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
            <Button
              type="button"
              size="sm"
              variant="royal"
              disabled={isReordering}
              onClick={onSaveOrder}
            >
              <Save className="h-3.5 w-3.5" />
              {isReordering ? "Saving Order..." : "Save Order"}
            </Button>
          </div>
        </div>
      )}

      {/* Desktop & Tablet Table */}
      <div className="hidden md:block overflow-x-auto rounded-md border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
            <tr>
              <th className="px-4 py-3">Order</th>
              <th className="px-4 py-3">Subject</th>
              <th className="px-4 py-3">Marks (Pass / Max)</th>
              <th className="px-4 py-3">Date &amp; 24h Window</th>
              <th className="px-4 py-3">Duration</th>
              <th className="px-4 py-3">Instructions</th>
              {canMutate && <th className="px-4 py-3 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {subjects.map((subject, idx) => {
              const subjectConflicts = conflictsBySubjectId.get(subject.id) ?? [];
              return (
                <tr key={subject.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 align-top tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="navyOutline">#{idx + 1}</Badge>
                      {canMutate && subjects.length > 1 && (
                        <div className="flex flex-col gap-0.5">
                          <button
                            type="button"
                            aria-label={`Move ${subject.subjectCode} up`}
                            disabled={idx === 0 || isReordering}
                            onClick={() => onMove(idx, "up")}
                            className="rounded border border-slate-200 p-0.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${subject.subjectCode} down`}
                            disabled={idx === subjects.length - 1 || isReordering}
                            onClick={() => onMove(idx, "down")}
                            className="rounded border border-slate-200 p-0.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3 align-top">
                    <div className="font-semibold text-navy-900">
                      {subject.subjectCode} — {subject.subjectName}
                    </div>
                    {subjectConflicts.length > 0 && (
                      <div className="mt-1 inline-flex items-center gap-1 rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        <AlertTriangle className="h-3 w-3 text-amber-700" />
                        {subjectConflicts.length} cross-exam warning(s)
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3 align-top tabular-nums text-navy-900">
                    {subject.passingMarks} / <strong>{subject.maxMarks}</strong>
                  </td>

                  <td className="px-4 py-3 align-top tabular-nums">
                    <div className="font-medium text-navy-900">
                      {subject.examDate}
                    </div>
                    <div className="text-xs text-slate-600">
                      {subject.startTime} – {subject.endTime}
                    </div>
                  </td>

                  <td className="px-4 py-3 align-top tabular-nums text-slate-700">
                    {subject.durationMinutes} min
                  </td>

                  <td className="px-4 py-3 align-top max-w-xs text-xs text-slate-600">
                    {subject.instructions ? (
                      <span className="line-clamp-2">{subject.instructions}</span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>

                  {canMutate && (
                    <td className="px-4 py-3 align-top text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isReordering}
                          aria-label={`Edit ${subject.subjectCode}`}
                          onClick={() => onEdit(subject)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isReordering}
                          aria-label={`Delete ${subject.subjectCode}`}
                          onClick={() => onDelete(subject)}
                          className="text-red-700 hover:border-red-300 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="space-y-3 md:hidden">
        {subjects.map((subject, idx) => {
          const subjectConflicts = conflictsBySubjectId.get(subject.id) ?? [];
          return (
            <div
              key={subject.id}
              className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="navyOutline">#{idx + 1}</Badge>
                    <span className="font-semibold text-sm text-navy-900">
                      {subject.subjectCode}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-navy-900 mt-1">
                    {subject.subjectName}
                  </p>
                </div>

                {canMutate && subjects.length > 1 && (
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={`Move ${subject.subjectCode} up`}
                      disabled={idx === 0 || isReordering}
                      onClick={() => onMove(idx, "up")}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={`Move ${subject.subjectCode} down`}
                      disabled={idx === subjects.length - 1 || isReordering}
                      onClick={() => onMove(idx, "down")}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 tabular-nums">
                <div>
                  <span className="block text-slate-400">Date &amp; Time</span>
                  <span className="font-medium text-navy-900">
                    {subject.examDate} ({subject.startTime}–{subject.endTime})
                  </span>
                </div>
                <div>
                  <span className="block text-slate-400">Pass / Max Marks</span>
                  <span className="font-medium text-navy-900">
                    {subject.passingMarks} / {subject.maxMarks} ({subject.durationMinutes} min)
                  </span>
                </div>
              </div>

              {subject.instructions && (
                <p className="text-xs text-slate-600 border-t border-slate-100 pt-2">
                  {subject.instructions}
                </p>
              )}

              {subjectConflicts.length > 0 && (
                <div className="flex items-center gap-1.5 rounded bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-xs text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                  <span>{subjectConflicts.length} cross-examination timetable conflict(s)</span>
                </div>
              )}

              {canMutate && (
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isReordering}
                    onClick={() => onEdit(subject)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isReordering}
                    onClick={() => onDelete(subject)}
                    className="text-red-700 hover:border-red-300 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
