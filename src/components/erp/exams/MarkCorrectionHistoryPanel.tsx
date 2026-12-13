"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, History, Loader2, Shield, X } from "lucide-react";
import type { ExamSubjectWorkspaceItem } from "@/lib/services/examination-marks";
import type { ExamMarkCorrectionHistoryDto } from "@/lib/services/examination-marks-review";
import {
  formatMarkDisplayValue,
  formatUtcTimestamp,
} from "@/components/erp/exams/exam-phase5-utils";
import { ExamMarkStatusBadge } from "@/components/erp/exams/ExamStatusBadges";
import { Button } from "@/components/ui/button";

export interface FocusedMarkHistoryTarget {
  markId: string;
  examSubjectId: string;
  studentName: string;
  admissionNumber: string;
}

interface MarkCorrectionHistoryPanelProps {
  examinationId: string;
  subjects: ExamSubjectWorkspaceItem[];
  historyEntries: ExamMarkCorrectionHistoryDto[];
  focusedMark: FocusedMarkHistoryTarget | null;
  onClearFocusedMark: () => void;
}

export function MarkCorrectionHistoryPanel({
  examinationId,
  subjects,
  historyEntries,
  focusedMark,
  onClearFocusedMark,
}: MarkCorrectionHistoryPanelProps) {
  const [subjectFilter, setSubjectFilter] = useState<string>("ALL");
  const [focusedEntries, setFocusedEntries] = useState<
    ExamMarkCorrectionHistoryDto[] | null
  >(null);
  const [isLoadingFocused, setIsLoadingFocused] = useState(false);
  const [focusedError, setFocusedError] = useState<string | null>(null);

  useEffect(() => {
    if (!focusedMark) {
      setFocusedEntries(null);
      setFocusedError(null);
      setIsLoadingFocused(false);
      return;
    }

    let cancelled = false;
    setIsLoadingFocused(true);
    setFocusedError(null);

    const url = `/api/erp/exams/${examinationId}/marks/${focusedMark.markId}/corrections?examSubjectId=${encodeURIComponent(
      focusedMark.examSubjectId
    )}`;

    fetch(url, { method: "GET", cache: "no-store" })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json?.ok) {
          throw new Error(
            json?.message ?? "Failed to load mark correction history."
          );
        }
        return (json.data?.history ?? []) as ExamMarkCorrectionHistoryDto[];
      })
      .then((rows) => {
        if (!cancelled) {
          setFocusedEntries(rows);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setFocusedError(
            err instanceof Error
              ? err.message
              : "Failed to load mark correction history."
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingFocused(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [examinationId, focusedMark]);

  const displayedEntries = useMemo(() => {
    if (focusedMark) {
      return focusedEntries ?? [];
    }
    if (subjectFilter === "ALL") {
      return historyEntries;
    }
    return historyEntries.filter((e) => e.examSubjectId === subjectFilter);
  }, [focusedMark, focusedEntries, historyEntries, subjectFilter]);

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Shield className="h-4 w-4 text-royal-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display text-base font-bold text-navy-900">
                Immutable Mark Correction History
              </h3>
              <p className="text-xs text-slate-600">
                Append-only audit trail recording every authorized post-submission
                mark change. Entries cannot be edited or deleted.
              </p>
            </div>
          </div>

          {focusedMark ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClearFocusedMark}
            >
              <X className="mr-1.5 h-3.5 w-3.5" />
              Show All Exam Corrections
            </Button>
          ) : (
            <select
              aria-label="Filter correction history by subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-navy-900 focus:border-royal-600 focus:outline-none"
            >
              <option value="ALL">
                All Subjects ({historyEntries.length})
              </option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.subjectCode} — {sub.subjectName}
                </option>
              ))}
            </select>
          )}
        </div>

        {focusedMark && (
          <div className="rounded border border-royal-200 bg-royal-50/60 px-3 py-2 text-xs text-navy-900">
            Filtering correction history for{" "}
            <strong>{focusedMark.studentName}</strong> (
            <span className="font-mono">{focusedMark.admissionNumber}</span>)
          </div>
        )}
      </div>

      {focusedError && (
        <div className="rounded-md border border-saffron-200 bg-saffron-50 px-4 py-3 text-xs text-saffron-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{focusedError}</span>
        </div>
      )}

      {isLoadingFocused ? (
        <div className="rounded-md border border-slate-200 bg-white p-10 text-center text-sm text-slate-600 flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-royal-600" />
          <span>Loading mark correction history...</span>
        </div>
      ) : displayedEntries.length === 0 ? (
        <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center space-y-1">
          <History className="mx-auto h-6 w-6 text-slate-400" />
          <p className="text-sm font-medium text-navy-900">
            No mark corrections recorded
          </p>
          <p className="text-xs text-slate-500">
            Authorized corrections to submitted marks will appear here
            chronologically.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-slate-200 bg-white shadow-sm">
          <table className="min-w-[880px] w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-600">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-3 py-3">Student</th>
                <th className="px-3 py-3">Subject</th>
                <th className="px-3 py-3">Previous</th>
                <th className="px-3 py-3">New Value</th>
                <th className="px-3 py-3">Reason</th>
                <th className="px-4 py-3">Corrected By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {displayedEntries.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 align-top text-xs text-slate-600 tabular-nums whitespace-nowrap">
                    {formatUtcTimestamp(entry.correctedAt)}
                  </td>
                  <td className="px-3 py-3 align-top">
                    <div className="font-semibold text-navy-900">
                      {entry.studentName}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      <span className="font-mono">{entry.admissionNumber}</span>
                      {entry.rollNumber ? ` • Roll: ${entry.rollNumber}` : ""}
                    </div>
                  </td>
                  <td className="px-3 py-3 align-top text-xs">
                    <span className="font-mono font-semibold text-navy-900">
                      {entry.subjectCode}
                    </span>
                    <span className="block text-slate-600">
                      {entry.subjectName}
                    </span>
                  </td>
                  <td className="px-3 py-3 align-top text-xs space-y-1">
                    <ExamMarkStatusBadge status={entry.previousStatus} />
                    <div className="font-medium text-slate-700 tabular-nums">
                      {formatMarkDisplayValue(
                        entry.previousStatus,
                        entry.previousMarks
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3 align-top text-xs space-y-1">
                    <ExamMarkStatusBadge status={entry.newStatus} />
                    <div className="font-semibold text-navy-900 tabular-nums">
                      {formatMarkDisplayValue(entry.newStatus, entry.newMarks)}
                    </div>
                  </td>
                  <td className="px-3 py-3 align-top text-xs text-slate-700 max-w-[260px]">
                    {entry.reason}
                  </td>
                  <td className="px-4 py-3 align-top text-xs">
                    <div className="font-semibold text-navy-900">
                      {entry.correctedBy.fullName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {entry.correctedBy.email}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
