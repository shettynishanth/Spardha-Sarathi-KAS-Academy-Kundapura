import type {
  ExamMarkRosterRowDto,
  ExamSubjectWorkspaceItem,
  getExamMarksWorkspace,
} from "@/lib/services/examination-marks";

export type ExamMarksWorkspaceResult = Awaited<
  ReturnType<typeof getExamMarksWorkspace>
>;
export type ExamMarksWorkspaceOk = Extract<
  ExamMarksWorkspaceResult,
  { status: "OK" }
>;
import type { SubjectMarksProgressStatus } from "@/lib/services/examination-marks-scope";
import type { ExamResultStatusValue } from "@/lib/validations/stage4d";
import {
  EXAM_MARK_STATUS_LABELS,
  MAX_BULK_MARK_ENTRIES,
  examMarkDraftItemSchema,
  validateMarksAgainstSubjectMax,
  type ExamMarkStatusValue,
  type ExamMarksBulkDraftInput,
} from "@/lib/validations/stage4d-phase5";

export interface DraftMarkRowState {
  registrationId: string;
  studentId: string;
  status: ExamMarkStatusValue;
  marksInput: string;
  remarksInput: string;
  expectedUpdatedAt: string | null;
  isSubmittedRow: boolean;
  originalKey: string;
}

export const SUBJECT_PROGRESS_LABELS: Record<SubjectMarksProgressStatus, string> = {
  NOT_STARTED: "Not Started",
  DRAFT_IN_PROGRESS: "Draft In Progress",
  READY_TO_SUBMIT: "Ready to Submit",
  SUBMITTED: "Submitted",
};

export function serializeDraftRowOriginalKey(
  status: ExamMarkStatusValue,
  marksInput: string,
  remarksInput: string
): string {
  return `${status}|${marksInput.trim()}|${remarksInput.trim()}`;
}

export function buildDraftRowStateMap(
  roster: ExamMarkRosterRowDto[]
): Record<string, DraftMarkRowState> {
  const next: Record<string, DraftMarkRowState> = {};

  for (const row of roster) {
    const status: ExamMarkStatusValue = row.mark?.status ?? "EVALUATED";
    const marksInput =
      row.mark && row.mark.marksObtained !== null
        ? String(row.mark.marksObtained)
        : "";
    const remarksInput = row.mark?.remarks ?? "";
    const isSubmittedRow = row.mark ? !row.mark.isDraft : false;

    next[row.registrationId] = {
      registrationId: row.registrationId,
      studentId: row.studentId,
      status,
      marksInput: status === "EVALUATED" ? marksInput : "",
      remarksInput,
      expectedUpdatedAt: row.mark?.updatedAt ?? null,
      isSubmittedRow,
      originalKey: serializeDraftRowOriginalKey(
        status,
        status === "EVALUATED" ? marksInput : "",
        remarksInput
      ),
    };
  }

  return next;
}

export function isDraftRowDirty(row: DraftMarkRowState): boolean {
  if (row.isSubmittedRow) return false;
  return (
    serializeDraftRowOriginalKey(
      row.status,
      row.status === "EVALUATED" ? row.marksInput : "",
      row.remarksInput
    ) !== row.originalKey
  );
}

/**
 * Strictly distinguishes blank (`""` -> `null`) from explicit numeric `"0"` -> `0`.
 * ABSENT and EXEMPT always coerce marksObtained to `null`.
 */
export function parseDraftMarksInput(
  marksInput: string,
  status: ExamMarkStatusValue
): { ok: true; value: number | null } | { ok: false; message: string } {
  if (status === "ABSENT" || status === "EXEMPT") {
    return { ok: true, value: null };
  }

  const trimmed = marksInput.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: null };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { ok: false, message: "Marks must be a finite number." };
  }

  return { ok: true, value: parsed };
}

export function validateDraftRowForSubject(
  rowState: DraftMarkRowState,
  subjectMaxMarks: number
):
  | {
      ok: true;
      entry: ExamMarksBulkDraftInput["entries"][number];
    }
  | {
      ok: false;
      message: string;
    } {
  const parsedValue = parseDraftMarksInput(
    rowState.marksInput,
    rowState.status
  );
  if (!parsedValue.ok) {
    return parsedValue;
  }

  const schemaResult = examMarkDraftItemSchema.safeParse({
    registrationId: rowState.registrationId,
    studentId: rowState.studentId,
    status: rowState.status,
    marksObtained: parsedValue.value,
    remarks: rowState.remarksInput,
    expectedUpdatedAt: rowState.expectedUpdatedAt,
  });

  if (!schemaResult.success) {
    return {
      ok: false,
      message:
        schemaResult.error.issues[0]?.message ?? "Invalid mark entry values.",
    };
  }

  const maxCheck = validateMarksAgainstSubjectMax(
    schemaResult.data.marksObtained,
    subjectMaxMarks
  );
  if (!maxCheck.valid) {
    return {
      ok: false,
      message: maxCheck.reason ?? `Marks cannot exceed ${subjectMaxMarks}.`,
    };
  }

  return { ok: true, entry: schemaResult.data };
}

export function buildDirtyDraftEntries(
  roster: ExamMarkRosterRowDto[],
  rowStates: Record<string, DraftMarkRowState>,
  subjectMaxMarks: number
):
  | {
      ok: true;
      entries: ExamMarksBulkDraftInput["entries"];
    }
  | {
      ok: false;
      message: string;
      errorsByRegId: Record<string, string>;
    } {
  const entries: ExamMarksBulkDraftInput["entries"] = [];
  const errorsByRegId: Record<string, string> = {};

  for (const row of roster) {
    const state = rowStates[row.registrationId];
    if (!state || !isDraftRowDirty(state)) continue;

    const validated = validateDraftRowForSubject(state, subjectMaxMarks);
    if (!validated.ok) {
      errorsByRegId[row.registrationId] = validated.message;
    } else {
      entries.push(validated.entry);
    }
  }

  const errorKeys = Object.keys(errorsByRegId);
  if (errorKeys.length > 0) {
    return {
      ok: false,
      message:
        errorsByRegId[errorKeys[0]] ??
        "Please resolve validation errors in the highlighted rows.",
      errorsByRegId,
    };
  }

  if (entries.length === 0) {
    return {
      ok: false,
      message: "No unsaved mark changes detected.",
      errorsByRegId: {},
    };
  }

  if (entries.length > MAX_BULK_MARK_ENTRIES) {
    return {
      ok: false,
      message: `Cannot save more than ${MAX_BULK_MARK_ENTRIES} draft entries in a single batch. Save in smaller groups.`,
      errorsByRegId: {},
    };
  }

  return { ok: true, entries };
}

export function isRosterRowMissingMark(
  row: ExamMarkRosterRowDto,
  draftState?: DraftMarkRowState
): boolean {
  if (draftState && !draftState.isSubmittedRow) {
    if (draftState.status === "ABSENT" || draftState.status === "EXEMPT") {
      return false;
    }
    const parsed = parseDraftMarksInput(
      draftState.marksInput,
      draftState.status
    );
    return !parsed.ok || parsed.value === null;
  }

  if (!row.mark) return true;
  if (row.mark.status === "EVALUATED" && row.mark.marksObtained === null) {
    return true;
  }
  return false;
}

export type MarksRosterFilterStatus =
  | "ALL"
  | "MISSING"
  | "DRAFT"
  | "SUBMITTED"
  | ExamMarkStatusValue;

export function filterMarksRosterRows(
  roster: ExamMarkRosterRowDto[],
  rowStates: Record<string, DraftMarkRowState>,
  filters: {
    search: string;
    status: MarksRosterFilterStatus;
    batchId: string;
  }
): ExamMarkRosterRowDto[] {
  const query = filters.search.trim().toLowerCase();

  return roster.filter((row) => {
    if (filters.batchId !== "ALL" && row.batch?.id !== filters.batchId) {
      return false;
    }

    if (query.length > 0) {
      const haystacks = [
        row.studentName,
        row.admissionNumber,
        row.rollNumber ?? "",
        row.batch?.code ?? "",
        row.batch?.name ?? "",
      ];
      if (!haystacks.some((h) => h.toLowerCase().includes(query))) {
        return false;
      }
    }

    const draftState = rowStates[row.registrationId];
    const effectiveStatus = draftState?.status ?? row.mark?.status ?? null;
    const isMissing = isRosterRowMissingMark(row, draftState);

    switch (filters.status) {
      case "ALL":
        return true;
      case "MISSING":
        return isMissing;
      case "DRAFT":
        return Boolean(row.mark?.isDraft);
      case "SUBMITTED":
        return Boolean(row.mark && !row.mark.isDraft);
      case "EVALUATED":
      case "ABSENT":
      case "EXEMPT":
        return effectiveStatus === filters.status && !isMissing;
      default:
        return true;
    }
  });
}

export function formatUtcTimestamp(iso: string | null | undefined): string {
  if (!iso) return "Not saved";
  return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

export function formatMarkDisplayValue(
  status: ExamMarkStatusValue,
  marksObtained: number | null,
  maxMarks?: number
): string {
  if (status === "ABSENT" || status === "EXEMPT") {
    return EXAM_MARK_STATUS_LABELS[status];
  }
  if (marksObtained === null) {
    return "Missing";
  }
  return maxMarks !== undefined
    ? `${marksObtained} / ${maxMarks}`
    : String(marksObtained);
}

export function isMarksWorkflowLockedReadOnly(
  resultStatus: ExamResultStatusValue
): boolean {
  return resultStatus === "APPROVED" || resultStatus === "PUBLISHED";
}

export function computeWorkspaceOverallSummary(
  subjects: ExamSubjectWorkspaceItem[]
) {
  let totalSubjects = subjects.length;
  let submittedSubjects = 0;
  let readySubjects = 0;
  let totalRegisteredSlots = 0;
  let totalRecordedSlots = 0;
  let totalMissingSlots = 0;

  for (const s of subjects) {
    if (s.readiness.progressStatus === "SUBMITTED") submittedSubjects++;
    else if (s.readiness.progressStatus === "READY_TO_SUBMIT") readySubjects++;
    totalRegisteredSlots += s.readiness.registeredCount;
    totalRecordedSlots += s.readiness.recordedCount;
    totalMissingSlots += s.readiness.missingCount;
  }

  return {
    totalSubjects,
    submittedSubjects,
    readySubjects,
    totalRegisteredSlots,
    totalRecordedSlots,
    totalMissingSlots,
  };
}
