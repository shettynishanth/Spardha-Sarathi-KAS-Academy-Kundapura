import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  hasNonPortalPermission,
  hasPortalPermission,
  type AuthContext,
} from "@/lib/auth/scope";
import type { ExamResultStatusValue } from "@/lib/validations/stage4d";
import type { ExamMarkStatusValue } from "@/lib/validations/stage4d-phase5";
import type {
  ExamResultCalculationState,
  ExamResultOutcomeValue,
} from "@/lib/validations/stage4d-phase5-results";
import type { SubjectMarksReadinessResult } from "./examination-marks-scope";

const DECIMAL_INPUT_REGEX = /^(\d+)(?:\.(\d+))?$/;

export interface ExamResultsActorCapabilities {
  hasAnyRole: boolean;
  canPreviewResults: boolean;
  canCalculateResults: boolean;
  isPortalOnlyView: boolean;
}

/**
 * Resolves RBAC capabilities for Stage 4D Phase 5 Step 6 (Result Calculation & Preview).
 * - Uses `hasNonPortalPermission(EXAMINATIONS_RESULTS_REVIEW)` strictly:
 *   - Granted to: SUPER_ADMIN, INSTITUTE_ADMIN, PRINCIPAL, BRANCH_MANAGER (within branch scope).
 *   - Strictly denied to: FACULTY, ACCOUNTANT, ADMISSION_STAFF, STUDENT, and PARENT.
 */
export function resolveExamResultsActorCapabilities(
  ctx: Pick<AuthContext, "roles" | "permissions">
): ExamResultsActorCapabilities {
  if (ctx.roles.length === 0) {
    return {
      hasAnyRole: false,
      canPreviewResults: false,
      canCalculateResults: false,
      isPortalOnlyView: false,
    };
  }

  const canReviewResults = hasNonPortalPermission(
    ctx,
    PERMISSIONS.EXAMINATIONS_RESULTS_REVIEW
  );

  const canPortalView =
    hasPortalPermission(ctx, "STUDENT", PERMISSIONS.EXAMINATIONS_VIEW) ||
    hasPortalPermission(ctx, "PARENT", PERMISSIONS.EXAMINATIONS_VIEW);

  return {
    hasAnyRole: true,
    canPreviewResults: canReviewResults,
    canCalculateResults: canReviewResults,
    isPortalOnlyView: !canReviewResults && canPortalView,
  };
}

/**
 * Parses a non-negative decimal number, string, or Decimal-like value into integer hundredths (`scale = 100n`)
 * without performing floating-point multiplication or division.
 */
export function parseDecimalToScaledInt(
  raw: number | string | { toString(): string }
): bigint {
  const str = typeof raw === "number" ? raw.toString() : raw.toString().trim();
  const match = DECIMAL_INPUT_REGEX.exec(str);
  if (!match) {
    throw new Error(`Invalid non-negative decimal value: '${str}'.`);
  }

  const intPart = BigInt(match[1]);
  const rawFrac = match[2] ?? "";
  if (rawFrac.length > 2) {
    const trailing = rawFrac.slice(2);
    if (!/^0+$/.test(trailing)) {
      throw new Error(
        `Decimal value '${str}' exceeds 2 decimal places precision.`
      );
    }
  }
  const paddedFrac = rawFrac.slice(0, 2).padEnd(2, "0");
  return intPart * 100n + BigInt(paddedFrac);
}

/**
 * Formats integer hundredths (`BigInt`, `100n === 1.00`) to an exact fixed 2-decimal string.
 */
export function formatScaledIntToString(scaled: bigint): string {
  const sign = scaled < 0n ? "-" : "";
  const abs = scaled < 0n ? -scaled : scaled;
  const intPart = abs / 100n;
  const fracPart = abs % 100n;
  return `${sign}${intPart.toString()}.${fracPart.toString().padStart(2, "0")}`;
}

export function formatScaledIntToNumber(scaled: bigint): number {
  return Number(formatScaledIntToString(scaled));
}

/**
 * Computes exact percentage rounded HALF_UP to 2 decimal places (`scale = 100n`, e.g. `6667n === 66.67%`).
 * Returns `null` when `totalMaxMarksScaled === 0n` (e.g., all subjects EXEMPT).
 */
export function computePercentageHalfUpScaled(
  totalObtainedScaled: bigint,
  totalMaxMarksScaled: bigint
): bigint | null {
  if (totalMaxMarksScaled <= 0n) {
    return null;
  }
  if (totalObtainedScaled <= 0n) {
    return 0n;
  }

  const numerator = totalObtainedScaled * 10000n;
  let roundedScaled =
    (2n * numerator + totalMaxMarksScaled) / (2n * totalMaxMarksScaled);

  if (roundedScaled > 10000n) {
    roundedScaled = 10000n;
  }
  return roundedScaled;
}

export interface ResultCalculationSubjectInput {
  id: string;
  subjectCode: string;
  subjectName: string;
  maxMarks: number | string | { toString(): string };
  passingMarks: number | string | { toString(): string };
  displayOrder: number;
}

export interface ResultCalculationMarkInput {
  examSubjectId: string;
  status: ExamMarkStatusValue;
  marksObtained: number | string | { toString(): string } | null;
  isDraft: boolean;
}

export type SubjectResultOutcomeValue = "PASS" | "FAIL" | "ABSENT" | "EXEMPT";

export interface ComputedSubjectMarkBreakdown {
  examSubjectId: string;
  subjectCode: string;
  subjectName: string;
  maxMarks: number;
  maxMarksString: string;
  passingMarks: number;
  passingMarksString: string;
  markStatus: ExamMarkStatusValue;
  marksObtained: number | null;
  marksObtainedString: string | null;
  subjectOutcome: SubjectResultOutcomeValue;
  includedInTotals: boolean;
}

export interface ComputedStudentResultOutput {
  totalObtainedScaled: bigint;
  totalMaxMarksScaled: bigint;
  percentageScaled: bigint | null;
  totalObtained: number;
  totalObtainedString: string;
  totalMaxMarks: number;
  totalMaxMarksString: string;
  percentage: number | null;
  percentageString: string | null;
  outcome: ExamResultOutcomeValue;
  evaluatedSubjectCount: number;
  absentSubjectCount: number;
  exemptSubjectCount: number;
  passedSubjectCount: number;
  failedSubjectCount: number;
  subjectBreakdown: ComputedSubjectMarkBreakdown[];
}

/**
 * Pure decimal-safe calculation engine enforcing locked Phase 5 Step 6 business rules:
 * - EVALUATED: numeric score >= passingMarks => PASS, else FAIL (0 marks is valid evaluated score)
 * - ABSENT: obtained = 0, subject maxMarks included in totalMaxMarks, increments only absentSubjectCount
 * - EXEMPT: excluded from totalObtained and totalMaxMarks, increments only exemptSubjectCount
 * - All EXEMPT: outcome EXEMPT, totals 0.00, percentage null
 * - All required ABSENT: outcome ABSENT, percentage 0.00
 * - Mixed EVALUATED + ABSENT: outcome FAIL (required subject missed)
 * - Overall PASS: evaluatedSubjectCount > 0 && failedSubjectCount === 0 && absentSubjectCount === 0
 * - Invariant: passedSubjectCount + failedSubjectCount === evaluatedSubjectCount
 */
export function computeStudentExamResult(params: {
  subjects: ResultCalculationSubjectInput[];
  marksBySubjectId: ReadonlyMap<string, ResultCalculationMarkInput>;
}): ComputedStudentResultOutput {
  const { subjects, marksBySubjectId } = params;

  if (subjects.length === 0) {
    throw new Error("Cannot compute student result without examination subjects.");
  }

  let totalObtainedScaled = 0n;
  let totalMaxMarksScaled = 0n;
  let evaluatedSubjectCount = 0;
  let absentSubjectCount = 0;
  let exemptSubjectCount = 0;
  let passedSubjectCount = 0;
  let failedSubjectCount = 0;

  const subjectBreakdown: ComputedSubjectMarkBreakdown[] = [];

  for (const subject of subjects) {
    const mark = marksBySubjectId.get(subject.id);
    if (!mark) {
      throw new Error(
        `Missing mark record for subject '${subject.subjectCode}'.`
      );
    }
    if (mark.isDraft) {
      throw new Error(
        `Mark record for subject '${subject.subjectCode}' is still in draft state.`
      );
    }

    const maxScaled = parseDecimalToScaledInt(subject.maxMarks);
    const passingScaled = parseDecimalToScaledInt(subject.passingMarks);

    if (mark.status === "EXEMPT") {
      if (mark.marksObtained !== null) {
        throw new Error(
          `EXEMPT mark for subject '${subject.subjectCode}' must have null marks.`
        );
      }
      exemptSubjectCount += 1;
      subjectBreakdown.push({
        examSubjectId: subject.id,
        subjectCode: subject.subjectCode,
        subjectName: subject.subjectName,
        maxMarks: formatScaledIntToNumber(maxScaled),
        maxMarksString: formatScaledIntToString(maxScaled),
        passingMarks: formatScaledIntToNumber(passingScaled),
        passingMarksString: formatScaledIntToString(passingScaled),
        markStatus: "EXEMPT",
        marksObtained: null,
        marksObtainedString: null,
        subjectOutcome: "EXEMPT",
        includedInTotals: false,
      });
      continue;
    }

    if (mark.status === "ABSENT") {
      if (mark.marksObtained !== null) {
        throw new Error(
          `ABSENT mark for subject '${subject.subjectCode}' must have null marks.`
        );
      }
      absentSubjectCount += 1;
      totalMaxMarksScaled += maxScaled;
      subjectBreakdown.push({
        examSubjectId: subject.id,
        subjectCode: subject.subjectCode,
        subjectName: subject.subjectName,
        maxMarks: formatScaledIntToNumber(maxScaled),
        maxMarksString: formatScaledIntToString(maxScaled),
        passingMarks: formatScaledIntToNumber(passingScaled),
        passingMarksString: formatScaledIntToString(passingScaled),
        markStatus: "ABSENT",
        marksObtained: null,
        marksObtainedString: null,
        subjectOutcome: "ABSENT",
        includedInTotals: true,
      });
      continue;
    }

    if (mark.marksObtained === null) {
      throw new Error(
        `Submitted EVALUATED mark for subject '${subject.subjectCode}' cannot be null.`
      );
    }

    const obtainedScaled = parseDecimalToScaledInt(mark.marksObtained);
    if (obtainedScaled < 0n || obtainedScaled > maxScaled) {
      throw new Error(
        `Marks obtained for '${subject.subjectCode}' exceed valid subject bounds.`
      );
    }

    evaluatedSubjectCount += 1;
    totalObtainedScaled += obtainedScaled;
    totalMaxMarksScaled += maxScaled;

    const passedSubject = obtainedScaled >= passingScaled;
    if (passedSubject) {
      passedSubjectCount += 1;
    } else {
      failedSubjectCount += 1;
    }

    subjectBreakdown.push({
      examSubjectId: subject.id,
      subjectCode: subject.subjectCode,
      subjectName: subject.subjectName,
      maxMarks: formatScaledIntToNumber(maxScaled),
      maxMarksString: formatScaledIntToString(maxScaled),
      passingMarks: formatScaledIntToNumber(passingScaled),
      passingMarksString: formatScaledIntToString(passingScaled),
      markStatus: "EVALUATED",
      marksObtained: formatScaledIntToNumber(obtainedScaled),
      marksObtainedString: formatScaledIntToString(obtainedScaled),
      subjectOutcome: passedSubject ? "PASS" : "FAIL",
      includedInTotals: true,
    });
  }

  let outcome: ExamResultOutcomeValue;
  let percentageScaled: bigint | null;

  if (
    evaluatedSubjectCount === 0 &&
    absentSubjectCount === 0 &&
    exemptSubjectCount > 0
  ) {
    outcome = "EXEMPT";
    percentageScaled = null;
  } else if (evaluatedSubjectCount === 0 && absentSubjectCount > 0) {
    outcome = "ABSENT";
    percentageScaled = 0n;
  } else if (
    evaluatedSubjectCount > 0 &&
    failedSubjectCount === 0 &&
    absentSubjectCount === 0
  ) {
    outcome = "PASS";
    percentageScaled = computePercentageHalfUpScaled(
      totalObtainedScaled,
      totalMaxMarksScaled
    );
  } else {
    outcome = "FAIL";
    percentageScaled = computePercentageHalfUpScaled(
      totalObtainedScaled,
      totalMaxMarksScaled
    );
  }

  const totalObtainedString = formatScaledIntToString(totalObtainedScaled);
  const totalMaxMarksString = formatScaledIntToString(totalMaxMarksScaled);
  const percentageString =
    percentageScaled !== null
      ? formatScaledIntToString(percentageScaled)
      : null;

  return {
    totalObtainedScaled,
    totalMaxMarksScaled,
    percentageScaled,
    totalObtained: Number(totalObtainedString),
    totalObtainedString,
    totalMaxMarks: Number(totalMaxMarksString),
    totalMaxMarksString,
    percentage: percentageString !== null ? Number(percentageString) : null,
    percentageString,
    outcome,
    evaluatedSubjectCount,
    absentSubjectCount,
    exemptSubjectCount,
    passedSubjectCount,
    failedSubjectCount,
    subjectBreakdown,
  };
}

export function evaluateCalculateExamResultsPolicy(params: {
  resultStatus: ExamResultStatusValue;
  isActive: boolean;
  capabilities: Pick<ExamResultsActorCapabilities, "canCalculateResults">;
  subjectCount: number;
  activeRegistrationCount: number;
  unexpectedResultCount?: number;
  readinessList: Array<{
    subjectCode: string;
    readiness: Pick<
      SubjectMarksReadinessResult,
      "isComplete" | "missingCount" | "draftCount"
    >;
  }>;
}): { allowed: boolean; reason?: string } {
  const {
    resultStatus,
    isActive,
    capabilities,
    subjectCount,
    activeRegistrationCount,
    unexpectedResultCount = 0,
    readinessList,
  } = params;

  if (!capabilities.canCalculateResults) {
    return {
      allowed: false,
      reason:
        "Forbidden: missing non-portal 'examinations:results_review' permission.",
    };
  }

  if (!isActive) {
    return {
      allowed: false,
      reason: "Cannot calculate or recalculate results for an inactive examination.",
    };
  }

  if (resultStatus !== "UNDER_REVIEW") {
    return {
      allowed: false,
      reason: `Results can only be calculated or recalculated when examination status is 'UNDER_REVIEW' (current: '${resultStatus}').`,
    };
  }

  if (subjectCount === 0) {
    return {
      allowed: false,
      reason:
        "Cannot calculate results: examination has zero configured subjects.",
    };
  }

  if (activeRegistrationCount === 0) {
    return {
      allowed: false,
      reason:
        "Cannot calculate results: examination has zero active registered students.",
    };
  }

  if (unexpectedResultCount > 0) {
    return {
      allowed: false,
      reason: `Consistency blocker: ${unexpectedResultCount} existing result record(s) belong to cancelled, inactive, or deleted registrations. Resolve this inconsistency before recalculating.`,
    };
  }

  const incomplete = readinessList.filter(
    (item) =>
      !item.readiness.isComplete ||
      item.readiness.missingCount > 0 ||
      item.readiness.draftCount > 0
  );

  if (incomplete.length > 0) {
    const codes = incomplete.map((item) => item.subjectCode).join(", ");
    return {
      allowed: false,
      reason: `Cannot calculate results while subjects have missing or draft marks (${codes}).`,
    };
  }

  return { allowed: true };
}

export interface PersistedStudentResultComparisonRow {
  registrationId: string;
  studentId: string;
  batchId: string | null;
  totalObtained: number | string | { toString(): string };
  totalMaxMarks: number | string | { toString(): string };
  percentage: number | string | { toString(): string } | null;
  outcome: ExamResultOutcomeValue;
  evaluatedSubjectCount: number;
  absentSubjectCount: number;
  exemptSubjectCount: number;
  passedSubjectCount: number;
  failedSubjectCount: number;
  calculatedAt: Date;
}

export interface StalenessEvaluationInput {
  persistedResults: PersistedStudentResultComparisonRow[];
  activeRegistrations: Array<{
    id: string;
    studentId: string;
    resolvedBatchId: string | null;
    computedResult: ComputedStudentResultOutput | null;
  }>;
  subjectCount: number;
  hasIncompleteOrDraftMarks: boolean;
  latestActiveMarkUpdatedAt: Date | null;
  latestActiveMarkCorrectedAt: Date | null;
}

export interface StalenessEvaluationOutput {
  calculationState: ExamResultCalculationState;
  isStale: boolean;
  staleReasons: string[];
  unexpectedOrphanRegistrationIds: string[];
  missingResultRegistrationIds: string[];
  mismatchedResultRegistrationIds: string[];
}

/**
 * Authoritative stale-result detection:
 * - Primary: live recomputed aggregate/counter/outcome/batch diffs + active registration & subject completeness parity.
 * - Supporting: filtered calculation-relevant mark timestamps (`ExamMark.updatedAt`, `ExamMark.lastCorrectedAt`) vs `min(calculatedAt)`.
 * - Ignores unrelated student profile updates (`Student.updatedAt`) or timetable instructions/display-order changes.
 */
export function evaluateExamResultsStaleness(
  input: StalenessEvaluationInput
): StalenessEvaluationOutput {
  const {
    persistedResults,
    activeRegistrations,
    subjectCount,
    hasIncompleteOrDraftMarks,
    latestActiveMarkUpdatedAt,
    latestActiveMarkCorrectedAt,
  } = input;

  if (persistedResults.length === 0) {
    return {
      calculationState: "NOT_CALCULATED",
      isStale: false,
      staleReasons: [],
      unexpectedOrphanRegistrationIds: [],
      missingResultRegistrationIds: [],
      mismatchedResultRegistrationIds: [],
    };
  }

  const staleReasons: string[] = [];
  const activeByRegId = new Map(activeRegistrations.map((r) => [r.id, r]));
  const persistedByRegId = new Map(
    persistedResults.map((r) => [r.registrationId, r])
  );

  const unexpectedOrphanRegistrationIds: string[] = [];
  for (const row of persistedResults) {
    if (!activeByRegId.has(row.registrationId)) {
      unexpectedOrphanRegistrationIds.push(row.registrationId);
    }
  }
  if (unexpectedOrphanRegistrationIds.length > 0) {
    staleReasons.push(
      `${unexpectedOrphanRegistrationIds.length} persisted result record(s) no longer correspond to an active registered non-deleted student.`
    );
  }

  const missingResultRegistrationIds: string[] = [];
  for (const reg of activeRegistrations) {
    if (!persistedByRegId.has(reg.id)) {
      missingResultRegistrationIds.push(reg.id);
    }
  }
  if (missingResultRegistrationIds.length > 0) {
    staleReasons.push(
      `${missingResultRegistrationIds.length} active registered student(s) do not yet have persisted result records.`
    );
  }

  if (hasIncompleteOrDraftMarks) {
    staleReasons.push(
      "Source marks are incomplete or contain draft entries compared to persisted results."
    );
  }

  const mismatchedResultRegistrationIds: string[] = [];
  let minCalculatedAtMs = Number.POSITIVE_INFINITY;

  for (const row of persistedResults) {
    const calcMs = row.calculatedAt.getTime();
    if (calcMs < minCalculatedAtMs) {
      minCalculatedAtMs = calcMs;
    }

    const active = activeByRegId.get(row.registrationId);
    if (!active || !active.computedResult) {
      continue;
    }

    const live = active.computedResult;
    const totalSubjOnRow =
      row.evaluatedSubjectCount +
      row.absentSubjectCount +
      row.exemptSubjectCount;

    const persistedObtainedScaled = parseDecimalToScaledInt(row.totalObtained);
    const persistedMaxScaled = parseDecimalToScaledInt(row.totalMaxMarks);
    const persistedPctScaled =
      row.percentage !== null ? parseDecimalToScaledInt(row.percentage) : null;

    const differs =
      totalSubjOnRow !== subjectCount ||
      persistedObtainedScaled !== live.totalObtainedScaled ||
      persistedMaxScaled !== live.totalMaxMarksScaled ||
      persistedPctScaled !== live.percentageScaled ||
      row.outcome !== live.outcome ||
      row.evaluatedSubjectCount !== live.evaluatedSubjectCount ||
      row.absentSubjectCount !== live.absentSubjectCount ||
      row.exemptSubjectCount !== live.exemptSubjectCount ||
      row.passedSubjectCount !== live.passedSubjectCount ||
      row.failedSubjectCount !== live.failedSubjectCount ||
      row.batchId !== active.resolvedBatchId;

    if (differs) {
      mismatchedResultRegistrationIds.push(row.registrationId);
    }
  }

  if (mismatchedResultRegistrationIds.length > 0) {
    staleReasons.push(
      `${mismatchedResultRegistrationIds.length} student result(s) differ from current marks, passing criteria, or enrollment batch allocation.`
    );
  }

  if (Number.isFinite(minCalculatedAtMs)) {
    const markTimestampUpdated =
      (latestActiveMarkUpdatedAt !== null &&
        latestActiveMarkUpdatedAt.getTime() > minCalculatedAtMs) ||
      (latestActiveMarkCorrectedAt !== null &&
        latestActiveMarkCorrectedAt.getTime() > minCalculatedAtMs);

    if (markTimestampUpdated && mismatchedResultRegistrationIds.length === 0) {
      staleReasons.push(
        "Submitted marks or corrections were updated after the last result calculation."
      );
    }
  }

  const isStale = staleReasons.length > 0;
  return {
    calculationState: isStale ? "STALE" : "CALCULATED_CURRENT",
    isStale,
    staleReasons,
    unexpectedOrphanRegistrationIds,
    missingResultRegistrationIds,
    mismatchedResultRegistrationIds,
  };
}

export interface StudentEnrollmentBatchRow {
  branchId: string;
  academicYearId: string | null;
  courseId: string | null;
  batchId: string | null;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  isCurrent: boolean;
  status: string;
}

/**
 * Resolves a hierarchy-valid `ExamStudentResult.batchId`:
 * - Batch-scoped exam (`exam.batchId !== null`): must equal `exam.batchId` (`exam_results_batch_scope_trg`).
 * - Course-wide exam (`exam.batchId === null`): picks the most recent date-effective enrollment batch
 *   matching `(branchId, academicYearId, courseId)` over `[startDateIso, endDateIso]`; falls back to
 *   `student.batchId` ONLY if the student's current hierarchy matches the exam hierarchy, else `null`.
 */
export function resolveResultBatchIdForStudent(
  student: {
    branchId: string;
    academicYearId: string | null;
    courseId: string | null;
    batchId: string | null;
    enrollmentHistory: StudentEnrollmentBatchRow[];
  },
  exam: {
    branchId: string;
    academicYearId: string;
    courseId: string;
    batchId: string | null;
    startDateIso: string;
    endDateIso: string;
  }
): string | null {
  if (exam.batchId !== null) {
    return exam.batchId;
  }

  const matchingRows = student.enrollmentHistory
    .filter((row) => {
      if (!row.batchId) return false;
      if (row.branchId !== exam.branchId) return false;
      if (row.academicYearId !== exam.academicYearId) return false;
      if (row.courseId !== exam.courseId) return false;

      const fromIso = row.effectiveFrom.toISOString().slice(0, 10);
      const toIso = row.effectiveTo
        ? row.effectiveTo.toISOString().slice(0, 10)
        : null;

      if (row.status === "WITHDRAWN" && !toIso) return false;
      if (
        !row.isCurrent &&
        !toIso &&
        (row.status === "TRANSFERRED" || row.status === "WITHDRAWN")
      ) {
        return false;
      }
      if (fromIso > exam.endDateIso) return false;
      if (toIso && exam.startDateIso >= toIso) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
      return b.effectiveFrom.getTime() - a.effectiveFrom.getTime();
    });

  if (matchingRows.length > 0) {
    return matchingRows[0].batchId;
  }

  if (
    student.batchId &&
    student.branchId === exam.branchId &&
    student.academicYearId === exam.academicYearId &&
    student.courseId === exam.courseId
  ) {
    return student.batchId;
  }

  return null;
}
