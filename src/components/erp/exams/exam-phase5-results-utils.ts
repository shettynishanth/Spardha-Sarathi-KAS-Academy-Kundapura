import type {
  ExamResultPreviewStudentRowDto,
  ExamResultsPreviewPayload,
} from "@/lib/services/examination-results";
import {
  EXAM_RESULT_OUTCOME_LABELS,
  type ExamResultCalculationState,
  type ExamResultOutcomeValue,
} from "@/lib/validations/stage4d-phase5-results";

export type ExamResultsPreviewOk = Extract<
  ExamResultsPreviewPayload,
  { status: "OK" }
>;

export const CALCULATION_STATE_LABELS: Record<
  ExamResultCalculationState,
  string
> = {
  NOT_CALCULATED: "Uncalculated Live Preview (Not Yet Saved)",
  CALCULATED_CURRENT: "Calculated (Current)",
  STALE: "Updated Preview – Not Yet Saved",
};

export function formatResultPercentage(value: number | null): string {
  if (value === null) return "N/A";
  return `${value.toFixed(2)}%`;
}

export function formatResultTotals(
  obtained: number | null,
  maxMarks: number | null
): string {
  if (obtained === null || maxMarks === null) return "—";
  return `${obtained.toFixed(2)} / ${maxMarks.toFixed(2)}`;
}

export function formatRowStateLabel(
  row: Pick<ExamResultPreviewStudentRowDto, "rowState">
): string {
  switch (row.rowState) {
    case "PERSISTED":
      return "Persisted";
    case "UNSAVED_PREVIEW":
      return "Uncalculated Live Preview (Not Yet Saved)";
    case "UPDATED_PREVIEW_UNSAVED":
      return "Updated Preview – Not Yet Saved";
    case "BLOCKED_INCOMPLETE":
      return "Blocked (Incomplete Marks)";
  }
}

export function getOutcomeDisplayLabel(
  outcome: ExamResultOutcomeValue
): string {
  return EXAM_RESULT_OUTCOME_LABELS[outcome] ?? outcome;
}
