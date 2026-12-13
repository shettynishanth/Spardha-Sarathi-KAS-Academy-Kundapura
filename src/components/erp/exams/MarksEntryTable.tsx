"use client";

import { AlertCircle, History, Lock, PencilLine } from "lucide-react";
import type { ExamMarkRosterRowDto } from "@/lib/services/examination-marks";
import {
  formatMarkDisplayValue,
  formatUtcTimestamp,
  isDraftRowDirty,
  isRosterRowMissingMark,
  type DraftMarkRowState,
} from "@/components/erp/exams/exam-phase5-utils";
import { ExamMarkStatusBadge } from "@/components/erp/exams/ExamStatusBadges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  EXAM_MARK_STATUSES,
  EXAM_MARK_STATUS_LABELS,
  type ExamMarkStatusValue,
} from "@/lib/validations/stage4d-phase5";

interface MarksEntryTableProps {
  roster: ExamMarkRosterRowDto[];
  rowStates: Record<string, DraftMarkRowState>;
  rowErrors: Record<string, string>;
  subjectMaxMarks: number;
  passingMarks: number;
  canEditDrafts: boolean;
  canCorrectMarks: boolean;
  isWorkflowLocked: boolean;
  onStatusChange: (registrationId: string, status: ExamMarkStatusValue) => void;
  onMarksInputChange: (registrationId: string, marksInput: string) => void;
  onRemarksInputChange: (registrationId: string, remarksInput: string) => void;
  onResetRow?: (registrationId: string) => void;
  onCorrectMarkClick?: (row: ExamMarkRosterRowDto) => void;
  onViewMarkHistoryClick?: (row: ExamMarkRosterRowDto) => void;
}

export function MarksEntryTable({
  roster,
  rowStates,
  rowErrors,
  subjectMaxMarks,
  passingMarks,
  canEditDrafts,
  canCorrectMarks,
  isWorkflowLocked,
  onStatusChange,
  onMarksInputChange,
  onRemarksInputChange,
  onResetRow,
  onCorrectMarkClick,
  onViewMarkHistoryClick,
}: MarksEntryTableProps) {
  if (roster.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center">
        <p className="text-sm font-medium text-navy-900">
          No eligible registered students match the current filter.
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Ensure students are actively registered in this examination or adjust
          your search/batch filters.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-md border border-slate-200 bg-white shadow-sm">
      <table className="min-w-[920px] w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-600">
          <tr>
            <th className="px-4 py-3">Student</th>
            <th className="px-3 py-3">Batch</th>
            <th className="px-3 py-3 w-[140px]">Status</th>
            <th className="px-3 py-3 w-[150px]">
              Marks (0–{subjectMaxMarks})
            </th>
            <th className="px-3 py-3 min-w-[190px]">Remarks</th>
            <th className="px-3 py-3">Record State</th>
            <th className="px-4 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {roster.map((row) => {
            const state = rowStates[row.registrationId];
            const effectiveStatus: ExamMarkStatusValue =
              state?.status ?? row.mark?.status ?? "EVALUATED";
            const isSubmittedRow = Boolean(row.mark && !row.mark.isDraft);
            const rowEditable = canEditDrafts && !isSubmittedRow && !isWorkflowLocked;
            const dirty = state ? isDraftRowDirty(state) : false;
            const missing = isRosterRowMissingMark(row, state);
            const rowError = rowErrors[row.registrationId];
            const numericScore =
              effectiveStatus === "EVALUATED" &&
              state &&
              state.marksInput.trim().length > 0
                ? Number(state.marksInput)
                : row.mark?.marksObtained ?? null;
            const belowPassing =
              effectiveStatus === "EVALUATED" &&
              numericScore !== null &&
              Number.isFinite(numericScore) &&
              numericScore < passingMarks;

            return (
              <tr
                key={row.registrationId}
                className={
                  rowError
                    ? "bg-saffron-50/40"
                    : dirty
                    ? "bg-royal-50/30"
                    : missing
                    ? "bg-amber-50/20"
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
                  {rowError && (
                    <div className="mt-1.5 flex items-center gap-1 text-xs font-medium text-saffron-700">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{rowError}</span>
                    </div>
                  )}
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
                    <span className="text-slate-400">Unassigned</span>
                  )}
                </td>

                <td className="px-3 py-3 align-top">
                  {rowEditable ? (
                    <select
                      aria-label={`Mark status for ${row.studentName}`}
                      value={effectiveStatus}
                      onChange={(e) =>
                        onStatusChange(
                          row.registrationId,
                          e.target.value as ExamMarkStatusValue
                        )
                      }
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-navy-900 focus:border-royal-600 focus:outline-none"
                    >
                      {EXAM_MARK_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {EXAM_MARK_STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <ExamMarkStatusBadge status={effectiveStatus} />
                  )}
                </td>

                <td className="px-3 py-3 align-top">
                  {rowEditable ? (
                    <div className="space-y-1">
                      <Input
                        type="number"
                        step="0.01"
                        min={0}
                        max={subjectMaxMarks}
                        disabled={effectiveStatus !== "EVALUATED"}
                        placeholder={
                          effectiveStatus === "EVALUATED"
                            ? "Blank = missing"
                            : EXAM_MARK_STATUS_LABELS[effectiveStatus]
                        }
                        aria-label={`Marks obtained for ${row.studentName}`}
                        value={
                          effectiveStatus === "EVALUATED"
                            ? state?.marksInput ?? ""
                            : ""
                        }
                        onChange={(e) =>
                          onMarksInputChange(row.registrationId, e.target.value)
                        }
                        className="h-9 text-sm tabular-nums"
                      />
                      {belowPassing && (
                        <span className="block text-[11px] font-medium text-saffron-700">
                          Below passing ({passingMarks})
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-0.5 tabular-nums">
                      <span className="font-semibold text-navy-900">
                        {formatMarkDisplayValue(
                          effectiveStatus,
                          row.mark?.marksObtained ?? null,
                          subjectMaxMarks
                        )}
                      </span>
                      {belowPassing && (
                        <span className="block text-[11px] font-medium text-saffron-700">
                          Below passing ({passingMarks})
                        </span>
                      )}
                    </div>
                  )}
                </td>

                <td className="px-3 py-3 align-top">
                  {rowEditable ? (
                    <Input
                      type="text"
                      maxLength={300}
                      placeholder="Optional remarks (max 300 chars)"
                      aria-label={`Remarks for ${row.studentName}`}
                      value={state?.remarksInput ?? ""}
                      onChange={(e) =>
                        onRemarksInputChange(row.registrationId, e.target.value)
                      }
                      className="h-9 text-xs"
                    />
                  ) : (
                    <div className="text-xs text-slate-700">
                      {row.mark?.remarks ? (
                        row.mark.remarks
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </div>
                  )}
                </td>

                <td className="px-3 py-3 align-top text-xs">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1">
                      {isSubmittedRow ? (
                        <Badge variant="royal">Submitted</Badge>
                      ) : row.mark ? (
                        <Badge variant="gold">Draft</Badge>
                      ) : (
                        <Badge variant="neutral">Missing</Badge>
                      )}
                      {dirty && <Badge variant="saffron">Unsaved</Badge>}
                      {!dirty && missing && row.mark && (
                        <Badge variant="saffron">Blank Score</Badge>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {row.mark
                        ? formatUtcTimestamp(row.mark.updatedAt)
                        : "Not entered"}
                    </div>
                    {row.mark?.lastCorrectionReason && (
                      <div className="text-[11px] text-slate-600">
                        Corrected: {row.mark.lastCorrectionReason}
                      </div>
                    )}
                  </div>
                </td>

                <td className="px-4 py-3 align-top text-right">
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {dirty && onResetRow && rowEditable && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onResetRow(row.registrationId)}
                      >
                        Reset
                      </Button>
                    )}

                    {isSubmittedRow &&
                      canCorrectMarks &&
                      !isWorkflowLocked &&
                      onCorrectMarkClick && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onCorrectMarkClick(row)}
                        >
                          <PencilLine className="mr-1.5 h-3.5 w-3.5" />
                          Correct
                        </Button>
                      )}

                    {row.mark && onViewMarkHistoryClick && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onViewMarkHistoryClick(row)}
                      >
                        <History className="mr-1.5 h-3.5 w-3.5" />
                        History
                      </Button>
                    )}

                    {!rowEditable &&
                      !(isSubmittedRow && canCorrectMarks && !isWorkflowLocked) &&
                      !row.mark && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                          <Lock className="h-3 w-3" />
                          Locked
                        </span>
                      )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
