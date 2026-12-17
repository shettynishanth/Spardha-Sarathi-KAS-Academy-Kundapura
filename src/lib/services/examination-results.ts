import "server-only";
import { prisma } from "@/lib/db/prisma";
import { recordAuditLog } from "@/lib/audit/logger";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError } from "@/lib/auth/session";
import {
  canAccessBranch,
  hasNonPortalPermission,
  type AuthContext,
} from "@/lib/auth/scope";
import { DomainError } from "@/lib/db/status";
import { isValidUuid } from "@/lib/validations/ids";
import type {
  ExamResultStatusValue,
  ExamTypeValue,
} from "@/lib/validations/stage4d";
import type { ExamMarkStatusValue } from "@/lib/validations/stage4d-phase5";
import {
  calculateExamResultsSchema,
  examResultsPreviewQuerySchema,
  type ExamResultCalculationState,
  type ExamResultOutcomeValue,
  type ExamResultsPreviewQueryInput,
} from "@/lib/validations/stage4d-phase5-results";
import { evaluateSubjectMarksReadiness } from "./examination-marks-scope";
import { lockExaminationInTx } from "./examination-phase4";
import {
  computePercentageHalfUpScaled,
  computeStudentExamResult,
  evaluateCalculateExamResultsPolicy,
  evaluateExamResultsStaleness,
  formatScaledIntToNumber,
  parseDecimalToScaledInt,
  resolveExamResultsActorCapabilities,
  resolveResultBatchIdForStudent,
  type ComputedStudentResultOutput,
  type ComputedSubjectMarkBreakdown,
  type ExamResultsActorCapabilities,
} from "./examination-results-scope";

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function assertNonPortalResultsReviewer(
  ctx: Pick<AuthContext, "roles" | "permissions">
) {
  if (!hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_RESULTS_REVIEW)) {
    throw new AuthorizationError(
      "Forbidden: missing non-portal 'examinations:results_review' permission.",
      403
    );
  }
}

export type ResultsPreviewRowState =
  | "PERSISTED"
  | "UNSAVED_PREVIEW"
  | "UPDATED_PREVIEW_UNSAVED"
  | "BLOCKED_INCOMPLETE";

export interface ExamResultPreviewStudentRowDto {
  registrationId: string;
  studentId: string;
  admissionNumber: string;
  rollNumber: string | null;
  studentName: string;
  batch: { id: string; code: string; name: string } | null;
  rowState: ResultsPreviewRowState;
  isPersisted: boolean;
  calculatedAt: string | null;
  totalObtained: number | null;
  totalMaxMarks: number | null;
  percentage: number | null;
  outcome: ExamResultOutcomeValue | null;
  evaluatedSubjectCount: number | null;
  absentSubjectCount: number | null;
  exemptSubjectCount: number | null;
  passedSubjectCount: number | null;
  failedSubjectCount: number | null;
  blockerMessage: string | null;
  subjectBreakdown: ComputedSubjectMarkBreakdown[];
}

export interface UnexpectedOrphanResultDto {
  id: string;
  registrationId: string;
  studentId: string;
  admissionNumber: string;
  studentName: string;
  registrationStatus: string;
  studentDeleted: boolean;
  calculatedAt: string;
}

export interface ExamResultsPreviewSummaryDto {
  activeRegisteredCount: number;
  subjectCount: number;
  persistedResultCount: number;
  previewableStudentCount: number;
  blockedStudentCount: number;
  passCount: number;
  failCount: number;
  absentCount: number;
  exemptCount: number;
  passRatePercentage: number | null;
  averagePercentage: number | null;
  highestPercentage: number | null;
  latestCalculatedAt: string | null;
}

export interface ExamResultsPreviewSubjectColumnDto {
  id: string;
  subjectCode: string;
  subjectName: string;
  maxMarks: number;
  passingMarks: number;
  displayOrder: number;
}

export type ExamResultsPreviewPayload =
  | { status: "NOT_FOUND" }
  | { status: "FORBIDDEN" }
  | {
      status: "OK";
      examination: {
        id: string;
        code: string;
        name: string;
        examType: ExamTypeValue;
        startDate: string;
        endDate: string;
        isActive: boolean;
        resultStatus: ExamResultStatusValue;
        branch: { id: string; code: string; name: string };
        academicYear: { id: string; code: string; name: string };
        course: { id: string; code: string; title: string };
        batch: { id: string; code: string; name: string } | null;
      };
      capabilities: ExamResultsActorCapabilities;
      calculationState: ExamResultCalculationState;
      canComputePreview: boolean;
      canCalculateNow: boolean;
      calculationBlockReason: string | null;
      isStale: boolean;
      staleReasons: string[];
      unexpectedOrphanResults: UnexpectedOrphanResultDto[];
      subjects: ExamResultsPreviewSubjectColumnDto[];
      availableBatches: Array<{ id: string; code: string; name: string }>;
      summary: ExamResultsPreviewSummaryDto;
      items: ExamResultPreviewStudentRowDto[];
      totalCount: number;
      page: number;
      pageSize: number;
      totalPages: number;
    };

/**
 * Strictly read-only results preview supporting:
 * - NOT_CALCULATED: temporary live preview ("Uncalculated Live Preview (Not Yet Saved)") with 0 DB writes
 * - CALCULATED_CURRENT: persisted ExamStudentResult rows paired with matching current subject breakdown
 * - STALE: newly recomputed live values ("Updated Preview – Not Yet Saved"), never combining old totals with new marks
 * - Blockers when inputs are incomplete/draft or unexpected/orphaned ExamStudentResult records exist
 */
export async function getExaminationResultsPreview(
  ctx: AuthContext,
  examinationId: string,
  rawFilters: Partial<Omit<ExamResultsPreviewQueryInput, "examinationId">> = {}
): Promise<ExamResultsPreviewPayload> {
  assertNonPortalResultsReviewer(ctx);
  const capabilities = resolveExamResultsActorCapabilities(ctx);

  if (!isValidUuid(examinationId)) {
    return { status: "NOT_FOUND" };
  }

  const parsedFilters = examResultsPreviewQuerySchema.safeParse({
    examinationId,
    search: rawFilters.search,
    batchId: rawFilters.batchId,
    outcome: rawFilters.outcome,
    sortBy: rawFilters.sortBy,
    sortOrder: rawFilters.sortOrder,
    page: rawFilters.page,
    pageSize: rawFilters.pageSize,
  });
  if (!parsedFilters.success) {
    throw new DomainError(
      parsedFilters.error.issues[0]?.message ??
        "Invalid results preview query parameters."
    );
  }
  const filters = parsedFilters.data;

  const examination = await prisma.examination.findUnique({
    where: { id: examinationId },
    select: {
      id: true,
      instituteId: true,
      branchId: true,
      academicYearId: true,
      courseId: true,
      batchId: true,
      code: true,
      name: true,
      examType: true,
      startDate: true,
      endDate: true,
      isActive: true,
      resultStatus: true,
      branch: { select: { id: true, code: true, name: true } },
      academicYear: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, title: true } },
      batch: { select: { id: true, code: true, name: true } },
      subjects: {
        orderBy: [{ displayOrder: "asc" }, { examDate: "asc" }, { startTime: "asc" }],
        select: {
          id: true,
          subjectCode: true,
          subjectName: true,
          maxMarks: true,
          passingMarks: true,
          displayOrder: true,
        },
      },
    },
  });

  if (!examination || examination.instituteId !== ctx.instituteId) {
    return { status: "NOT_FOUND" };
  }

  if (!canAccessBranch(ctx, examination.branchId)) {
    return { status: "FORBIDDEN" };
  }

  const [activeRegistrations, allMarks, existingResults] = await Promise.all([
    prisma.examRegistration.findMany({
      where: {
        examinationId: examination.id,
        instituteId: ctx.instituteId,
        branchId: examination.branchId,
        status: "REGISTERED",
        student: { deletedAt: null },
      },
      orderBy: [
        { student: { user: { fullName: "asc" } } },
        { student: { admissionNumber: "asc" } },
      ],
      select: {
        id: true,
        studentId: true,
        status: true,
        student: {
          select: {
            id: true,
            admissionNumber: true,
            rollNumber: true,
            branchId: true,
            academicYearId: true,
            courseId: true,
            batchId: true,
            user: { select: { fullName: true } },
            batch: { select: { id: true, code: true, name: true } },
            enrollmentHistory: {
              select: {
                branchId: true,
                academicYearId: true,
                courseId: true,
                batchId: true,
                effectiveFrom: true,
                effectiveTo: true,
                isCurrent: true,
                status: true,
              },
            },
          },
        },
      },
    }),
    prisma.examMark.findMany({
      where: {
        examinationId: examination.id,
        instituteId: ctx.instituteId,
      },
      select: {
        id: true,
        examSubjectId: true,
        registrationId: true,
        studentId: true,
        status: true,
        marksObtained: true,
        isDraft: true,
        lastCorrectedAt: true,
        updatedAt: true,
      },
    }),
    prisma.examStudentResult.findMany({
      where: {
        examinationId: examination.id,
        instituteId: ctx.instituteId,
      },
      select: {
        id: true,
        registrationId: true,
        studentId: true,
        batchId: true,
        totalObtained: true,
        totalMaxMarks: true,
        percentage: true,
        outcome: true,
        evaluatedSubjectCount: true,
        absentSubjectCount: true,
        exemptSubjectCount: true,
        passedSubjectCount: true,
        failedSubjectCount: true,
        calculatedAt: true,
        batch: { select: { id: true, code: true, name: true } },
        registration: {
          select: {
            status: true,
            student: {
              select: {
                admissionNumber: true,
                deletedAt: true,
                user: { select: { fullName: true } },
              },
            },
          },
        },
      },
    }),
  ]);

  // Index marks strictly for active REGISTERED registrations
  const activeRegIds = new Set(activeRegistrations.map((r) => r.id));
  const marksByRegId = new Map<string, Map<string, (typeof allMarks)[number]>>();
  let latestActiveMarkUpdatedAt: Date | null = null;
  let latestActiveMarkCorrectedAt: Date | null = null;

  for (const mark of allMarks) {
    if (!activeRegIds.has(mark.registrationId)) continue;
    let subjectMap = marksByRegId.get(mark.registrationId);
    if (!subjectMap) {
      subjectMap = new Map();
      marksByRegId.set(mark.registrationId, subjectMap);
    }
    subjectMap.set(mark.examSubjectId, mark);

    if (
      latestActiveMarkUpdatedAt === null ||
      mark.updatedAt.getTime() > latestActiveMarkUpdatedAt.getTime()
    ) {
      latestActiveMarkUpdatedAt = mark.updatedAt;
    }
    if (
      mark.lastCorrectedAt !== null &&
      (latestActiveMarkCorrectedAt === null ||
        mark.lastCorrectedAt.getTime() > latestActiveMarkCorrectedAt.getTime())
    ) {
      latestActiveMarkCorrectedAt = mark.lastCorrectedAt;
    }
  }

  const readinessList = examination.subjects.map((subject) => {
    const subjectMarks = allMarks.filter((m) => m.examSubjectId === subject.id);
    const readiness = evaluateSubjectMarksReadiness({
      registrations: activeRegistrations.map((r) => ({
        id: r.id,
        studentId: r.studentId,
        status: "REGISTERED" as const,
      })),
      marks: subjectMarks.map((m) => ({
        registrationId: m.registrationId,
        studentId: m.studentId,
        status: m.status as ExamMarkStatusValue,
        marksObtained:
          m.marksObtained !== null ? Number(m.marksObtained) : null,
        isDraft: m.isDraft,
      })),
    });

    return {
      subjectCode: subject.subjectCode,
      readiness,
    };
  });

  const hasIncompleteOrDraftMarks = readinessList.some(
    (item) =>
      !item.readiness.isComplete ||
      item.readiness.missingCount > 0 ||
      item.readiness.draftCount > 0
  );

  // Batch metadata lookup across exam history & persisted results
  const examWindow = {
    branchId: examination.branchId,
    academicYearId: examination.academicYearId,
    courseId: examination.courseId,
    batchId: examination.batchId,
    startDateIso: toIsoDate(examination.startDate),
    endDateIso: toIsoDate(examination.endDate),
  };

  const batchIdsToLookup = new Set<string>();
  const resolvedBatchByRegId = new Map<string, string | null>();
  for (const reg of activeRegistrations) {
    const batchId = resolveResultBatchIdForStudent(reg.student, examWindow);
    resolvedBatchByRegId.set(reg.id, batchId);
    if (batchId) {
      batchIdsToLookup.add(batchId);
    }
  }
  for (const resRow of existingResults) {
    if (resRow.batchId) {
      batchIdsToLookup.add(resRow.batchId);
    }
  }

  const batchMetaMap = new Map<
    string,
    { id: string; code: string; name: string }
  >();
  if (examination.batch) {
    batchMetaMap.set(examination.batch.id, examination.batch);
  }
  for (const reg of activeRegistrations) {
    if (reg.student.batch) {
      batchMetaMap.set(reg.student.batch.id, reg.student.batch);
    }
  }
  const missingBatchMetaIds = Array.from(batchIdsToLookup).filter(
    (id) => !batchMetaMap.has(id)
  );
  if (missingBatchMetaIds.length > 0) {
    const extraBatches = await prisma.batch.findMany({
      where: {
        id: { in: missingBatchMetaIds },
        instituteId: ctx.instituteId,
      },
      select: { id: true, code: true, name: true },
    });
    for (const b of extraBatches) {
      batchMetaMap.set(b.id, b);
    }
  }

  // Recompute live per-student results wherever student's own marks across all subjects are complete & non-draft
  const liveComputedByRegId = new Map<
    string,
    {
      computed: ComputedStudentResultOutput | null;
      blockerMessage: string | null;
      partialBreakdown: ComputedSubjectMarkBreakdown[];
    }
  >();

  for (const reg of activeRegistrations) {
    const stuMarks: Map<string, (typeof allMarks)[number]> =
      marksByRegId.get(reg.id) ?? new Map<string, (typeof allMarks)[number]>();
    if (examination.subjects.length === 0) {
      liveComputedByRegId.set(reg.id, {
        computed: null,
        blockerMessage: "No examination subjects configured.",
        partialBreakdown: [],
      });
      continue;
    }

    let missingCountForStudent = 0;
    let draftCountForStudent = 0;
    for (const subj of examination.subjects) {
      const m = stuMarks.get(subj.id);
      if (!m) {
        missingCountForStudent += 1;
      } else if (m.isDraft) {
        draftCountForStudent += 1;
      } else if (m.status === "EVALUATED" && m.marksObtained === null) {
        missingCountForStudent += 1;
      }
    }

    if (missingCountForStudent > 0 || draftCountForStudent > 0) {
      const parts: string[] = [];
      if (missingCountForStudent > 0) {
        parts.push(`${missingCountForStudent} missing mark(s)`);
      }
      if (draftCountForStudent > 0) {
        parts.push(`${draftCountForStudent} draft mark(s)`);
      }
      liveComputedByRegId.set(reg.id, {
        computed: null,
        blockerMessage: `Incomplete source marks (${parts.join(", ")}).`,
        partialBreakdown: [],
      });
      continue;
    }

    const computed = computeStudentExamResult({
      subjects: examination.subjects,
      marksBySubjectId: new Map(
        Array.from(stuMarks.entries()).map(([subjId, m]) => [
          subjId,
          {
            examSubjectId: subjId,
            status: m.status as ExamMarkStatusValue,
            marksObtained: m.marksObtained,
            isDraft: m.isDraft,
          },
        ])
      ),
    });

    liveComputedByRegId.set(reg.id, {
      computed,
      blockerMessage: null,
      partialBreakdown: computed.subjectBreakdown,
    });
  }

  const staleness = evaluateExamResultsStaleness({
    persistedResults: existingResults.map((r) => ({
      registrationId: r.registrationId,
      studentId: r.studentId,
      batchId: r.batchId,
      totalObtained: r.totalObtained,
      totalMaxMarks: r.totalMaxMarks,
      percentage: r.percentage,
      outcome: r.outcome as ExamResultOutcomeValue,
      evaluatedSubjectCount: r.evaluatedSubjectCount,
      absentSubjectCount: r.absentSubjectCount,
      exemptSubjectCount: r.exemptSubjectCount,
      passedSubjectCount: r.passedSubjectCount,
      failedSubjectCount: r.failedSubjectCount,
      calculatedAt: r.calculatedAt,
    })),
    activeRegistrations: activeRegistrations.map((reg) => ({
      id: reg.id,
      studentId: reg.studentId,
      resolvedBatchId: resolvedBatchByRegId.get(reg.id) ?? null,
      computedResult: liveComputedByRegId.get(reg.id)?.computed ?? null,
    })),
    subjectCount: examination.subjects.length,
    hasIncompleteOrDraftMarks,
    latestActiveMarkUpdatedAt,
    latestActiveMarkCorrectedAt,
  });

  const orphanSet = new Set(staleness.unexpectedOrphanRegistrationIds);
  const unexpectedOrphanResults: UnexpectedOrphanResultDto[] = existingResults
    .filter((r) => orphanSet.has(r.registrationId))
    .map((r) => ({
      id: r.id,
      registrationId: r.registrationId,
      studentId: r.studentId,
      admissionNumber: r.registration.student.admissionNumber,
      studentName: r.registration.student.user.fullName,
      registrationStatus: r.registration.status,
      studentDeleted: r.registration.student.deletedAt !== null,
      calculatedAt: r.calculatedAt.toISOString(),
    }));

  const calculatePolicy = evaluateCalculateExamResultsPolicy({
    resultStatus: examination.resultStatus as ExamResultStatusValue,
    isActive: examination.isActive,
    capabilities,
    subjectCount: examination.subjects.length,
    activeRegistrationCount: activeRegistrations.length,
    unexpectedResultCount: unexpectedOrphanResults.length,
    readinessList,
  });

  const persistedByRegId = new Map(
    existingResults.map((r) => [r.registrationId, r])
  );

  const canComputePreview =
    examination.subjects.length > 0 &&
    activeRegistrations.length > 0 &&
    !hasIncompleteOrDraftMarks;

  // Assemble strictly consistent student rows:
  // - CALCULATED_CURRENT -> persisted aggregate totals + matching subject breakdown
  // - NOT_CALCULATED / STALE -> live recomputed totals paired with current subject marks (never mixing old persisted totals with new subject marks)
  const allRows: ExamResultPreviewStudentRowDto[] = activeRegistrations.map(
    (reg) => {
      const resolvedBatchId = resolvedBatchByRegId.get(reg.id) ?? null;
      const persisted = persistedByRegId.get(reg.id) ?? null;
      const liveInfo = liveComputedByRegId.get(reg.id);
      const batchIdForDisplay =
        staleness.calculationState === "CALCULATED_CURRENT" && persisted
          ? persisted.batchId
          : resolvedBatchId;
      const batchMeta = batchIdForDisplay
        ? batchMetaMap.get(batchIdForDisplay) ?? null
        : null;

      if (
        staleness.calculationState === "CALCULATED_CURRENT" &&
        persisted &&
        liveInfo?.computed
      ) {
        return {
          registrationId: reg.id,
          studentId: reg.studentId,
          admissionNumber: reg.student.admissionNumber,
          rollNumber: reg.student.rollNumber,
          studentName: reg.student.user.fullName,
          batch: batchMeta,
          rowState: "PERSISTED",
          isPersisted: true,
          calculatedAt: persisted.calculatedAt.toISOString(),
          totalObtained: Number(persisted.totalObtained),
          totalMaxMarks: Number(persisted.totalMaxMarks),
          percentage:
            persisted.percentage !== null ? Number(persisted.percentage) : null,
          outcome: persisted.outcome as ExamResultOutcomeValue,
          evaluatedSubjectCount: persisted.evaluatedSubjectCount,
          absentSubjectCount: persisted.absentSubjectCount,
          exemptSubjectCount: persisted.exemptSubjectCount,
          passedSubjectCount: persisted.passedSubjectCount,
          failedSubjectCount: persisted.failedSubjectCount,
          blockerMessage: null,
          subjectBreakdown: liveInfo.computed.subjectBreakdown,
        };
      }

      if (!liveInfo?.computed) {
        return {
          registrationId: reg.id,
          studentId: reg.studentId,
          admissionNumber: reg.student.admissionNumber,
          rollNumber: reg.student.rollNumber,
          studentName: reg.student.user.fullName,
          batch: batchMeta,
          rowState: "BLOCKED_INCOMPLETE",
          isPersisted: false,
          calculatedAt: persisted ? persisted.calculatedAt.toISOString() : null,
          totalObtained: null,
          totalMaxMarks: null,
          percentage: null,
          outcome: null,
          evaluatedSubjectCount: null,
          absentSubjectCount: null,
          exemptSubjectCount: null,
          passedSubjectCount: null,
          failedSubjectCount: null,
          blockerMessage:
            liveInfo?.blockerMessage ??
            "Marks are incomplete or still in draft state.",
          subjectBreakdown: [],
        };
      }

      const live = liveInfo.computed;
      return {
        registrationId: reg.id,
        studentId: reg.studentId,
        admissionNumber: reg.student.admissionNumber,
        rollNumber: reg.student.rollNumber,
        studentName: reg.student.user.fullName,
        batch: batchMeta,
        rowState:
          staleness.calculationState === "STALE"
            ? "UPDATED_PREVIEW_UNSAVED"
            : "UNSAVED_PREVIEW",
        isPersisted: false,
        calculatedAt: persisted ? persisted.calculatedAt.toISOString() : null,
        totalObtained: live.totalObtained,
        totalMaxMarks: live.totalMaxMarks,
        percentage: live.percentage,
        outcome: live.outcome,
        evaluatedSubjectCount: live.evaluatedSubjectCount,
        absentSubjectCount: live.absentSubjectCount,
        exemptSubjectCount: live.exemptSubjectCount,
        passedSubjectCount: live.passedSubjectCount,
        failedSubjectCount: live.failedSubjectCount,
        blockerMessage: null,
        subjectBreakdown: live.subjectBreakdown,
      };
    }
  );

  // Summary metrics computed strictly across previewable/persisted rows
  let previewableStudentCount = 0;
  let blockedStudentCount = 0;
  let passCount = 0;
  let failCount = 0;
  let absentCount = 0;
  let exemptCount = 0;
  let pctSumScaled = 0n;
  let pctCount = 0n;
  let highestPctScaled: bigint | null = null;
  let latestCalculatedAtDate: Date | null = null;

  for (const resRow of existingResults) {
    if (
      latestCalculatedAtDate === null ||
      resRow.calculatedAt.getTime() > latestCalculatedAtDate.getTime()
    ) {
      latestCalculatedAtDate = resRow.calculatedAt;
    }
  }

  for (const row of allRows) {
    if (row.rowState === "BLOCKED_INCOMPLETE" || row.outcome === null) {
      blockedStudentCount += 1;
      continue;
    }
    previewableStudentCount += 1;
    if (row.outcome === "PASS") passCount += 1;
    else if (row.outcome === "FAIL") failCount += 1;
    else if (row.outcome === "ABSENT") absentCount += 1;
    else if (row.outcome === "EXEMPT") exemptCount += 1;

    if (row.percentage !== null) {
      const scaled = parseDecimalToScaledInt(row.percentage);
      pctSumScaled += scaled;
      pctCount += 1n;
      if (highestPctScaled === null || scaled > highestPctScaled) {
        highestPctScaled = scaled;
      }
    }
  }

  const passDenominator = BigInt(passCount + failCount + absentCount) * 100n;
  const passRatePctScaled =
    passDenominator > 0n
      ? computePercentageHalfUpScaled(BigInt(passCount) * 100n, passDenominator)
      : null;

  const avgPctScaled =
    pctCount > 0n
      ? (2n * pctSumScaled + pctCount) / (2n * pctCount)
      : null;

  // Apply search / batch / outcome filters
  const q = filters.search?.toLowerCase();
  const filteredRows = allRows.filter((row) => {
    if (filters.batchId && row.batch?.id !== filters.batchId) {
      return false;
    }
    if (filters.outcome !== "ALL" && row.outcome !== filters.outcome) {
      return false;
    }
    if (q) {
      const haystacks = [
        row.studentName,
        row.admissionNumber,
        row.rollNumber ?? "",
        row.batch?.code ?? "",
        row.batch?.name ?? "",
      ];
      if (!haystacks.some((h) => h.toLowerCase().includes(q))) {
        return false;
      }
    }
    return true;
  });

  // Sort deterministically
  const dir = filters.sortOrder === "asc" ? 1 : -1;
  filteredRows.sort((a, b) => {
    if (filters.sortBy === "studentName") {
      return dir * a.studentName.localeCompare(b.studentName);
    }
    if (filters.sortBy === "admissionNumber") {
      return dir * a.admissionNumber.localeCompare(b.admissionNumber);
    }
    if (filters.sortBy === "percentage") {
      const av = a.percentage ?? -1;
      const bv = b.percentage ?? -1;
      if (av !== bv) return dir * (av - bv);
      return a.admissionNumber.localeCompare(b.admissionNumber);
    }
    const av = a.totalObtained ?? -1;
    const bv = b.totalObtained ?? -1;
    if (av !== bv) return dir * (av - bv);
    return a.admissionNumber.localeCompare(b.admissionNumber);
  });

  const totalCount = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / filters.pageSize));
  const safePage = Math.min(filters.page, totalPages);
  const startIdx = (safePage - 1) * filters.pageSize;
  const pagedItems = filteredRows.slice(startIdx, startIdx + filters.pageSize);

  const availableBatches = Array.from(batchMetaMap.values()).sort((a, b) =>
    a.code.localeCompare(b.code)
  );

  return {
    status: "OK",
    examination: {
      id: examination.id,
      code: examination.code,
      name: examination.name,
      examType: examination.examType as ExamTypeValue,
      startDate: toIsoDate(examination.startDate),
      endDate: toIsoDate(examination.endDate),
      isActive: examination.isActive,
      resultStatus: examination.resultStatus as ExamResultStatusValue,
      branch: examination.branch,
      academicYear: examination.academicYear,
      course: examination.course,
      batch: examination.batch,
    },
    capabilities,
    calculationState: staleness.calculationState,
    canComputePreview,
    canCalculateNow: calculatePolicy.allowed,
    calculationBlockReason: calculatePolicy.allowed
      ? null
      : (calculatePolicy.reason ?? null),
    isStale: staleness.isStale,
    staleReasons: staleness.staleReasons,
    unexpectedOrphanResults,
    subjects: examination.subjects.map((s) => ({
      id: s.id,
      subjectCode: s.subjectCode,
      subjectName: s.subjectName,
      maxMarks: Number(s.maxMarks),
      passingMarks: Number(s.passingMarks),
      displayOrder: s.displayOrder,
    })),
    availableBatches,
    summary: {
      activeRegisteredCount: activeRegistrations.length,
      subjectCount: examination.subjects.length,
      persistedResultCount: existingResults.length,
      previewableStudentCount,
      blockedStudentCount,
      passCount,
      failCount,
      absentCount,
      exemptCount,
      passRatePercentage:
        passRatePctScaled !== null
          ? formatScaledIntToNumber(passRatePctScaled)
          : null,
      averagePercentage:
        avgPctScaled !== null ? formatScaledIntToNumber(avgPctScaled) : null,
      highestPercentage:
        highestPctScaled !== null
          ? formatScaledIntToNumber(highestPctScaled)
          : null,
      latestCalculatedAt: latestCalculatedAtDate
        ? latestCalculatedAtDate.toISOString()
        : null,
    },
    items: pagedItems,
    totalCount,
    page: safePage,
    pageSize: filters.pageSize,
    totalPages,
  };
}

/**
 * Transactionally calculates and upserts latest ExamStudentResult rows for an UNDER_REVIEW examination.
 * - Acquires parent Examination FOR UPDATE first via lockExaminationInTx()
 * - Never changes Examination.resultStatus
 * - Never creates calculation-history or snapshot records
 * - Never deletes unexpected/orphaned ExamStudentResult rows (aborts cleanly as consistency blocker)
 */
export async function calculateExaminationResults(
  ctx: AuthContext,
  examinationId: string,
  reason?: string
) {
  assertNonPortalResultsReviewer(ctx);
  const capabilities = resolveExamResultsActorCapabilities(ctx);

  const parsed = calculateExamResultsSchema.safeParse({
    examinationId,
    reason,
  });
  if (!parsed.success) {
    throw new DomainError(
      parsed.error.issues[0]?.message ??
        "Invalid result calculation request."
    );
  }
  const data = parsed.data;

  const txResult = await prisma.$transaction(async (tx) => {
    // 1. Lock parent Examination row FOR UPDATE first
    const lockedExam = await lockExaminationInTx(
      tx,
      data.examinationId,
      ctx.instituteId
    );

    if (!canAccessBranch(ctx, lockedExam.branch_id)) {
      throw new AuthorizationError(
        "Forbidden: you do not have access to this examination's branch.",
        403
      );
    }

    // 2. Load subjects, active REGISTERED non-deleted registrations, marks, and existing results inside locked tx
    const [subjects, activeRegistrations, allMarks, existingResults] =
      await Promise.all([
        tx.examSubject.findMany({
          where: {
            examinationId: lockedExam.id,
            instituteId: ctx.instituteId,
          },
          orderBy: [
            { displayOrder: "asc" },
            { examDate: "asc" },
            { startTime: "asc" },
          ],
          select: {
            id: true,
            subjectCode: true,
            subjectName: true,
            maxMarks: true,
            passingMarks: true,
            displayOrder: true,
          },
        }),
        tx.examRegistration.findMany({
          where: {
            examinationId: lockedExam.id,
            instituteId: ctx.instituteId,
            branchId: lockedExam.branch_id,
            status: "REGISTERED",
            student: { deletedAt: null },
          },
          orderBy: [
            { student: { admissionNumber: "asc" } },
          ],
          select: {
            id: true,
            studentId: true,
            student: {
              select: {
                id: true,
                admissionNumber: true,
                branchId: true,
                academicYearId: true,
                courseId: true,
                batchId: true,
                enrollmentHistory: {
                  select: {
                    branchId: true,
                    academicYearId: true,
                    courseId: true,
                    batchId: true,
                    effectiveFrom: true,
                    effectiveTo: true,
                    isCurrent: true,
                    status: true,
                  },
                },
              },
            },
          },
        }),
        tx.examMark.findMany({
          where: {
            examinationId: lockedExam.id,
            instituteId: ctx.instituteId,
          },
          select: {
            id: true,
            examSubjectId: true,
            registrationId: true,
            studentId: true,
            status: true,
            marksObtained: true,
            isDraft: true,
          },
        }),
        tx.examStudentResult.findMany({
          where: {
            examinationId: lockedExam.id,
            instituteId: ctx.instituteId,
          },
          select: {
            id: true,
            registrationId: true,
            studentId: true,
            registration: {
              select: {
                status: true,
                student: {
                  select: {
                    admissionNumber: true,
                    deletedAt: true,
                  },
                },
              },
            },
          },
        }),
      ]);

    const activeRegIds = new Set(activeRegistrations.map((r) => r.id));
    const unexpectedOrphans = existingResults.filter(
      (r) =>
        !activeRegIds.has(r.registrationId) ||
        r.registration.status !== "REGISTERED" ||
        r.registration.student.deletedAt !== null
    );

    if (unexpectedOrphans.length > 0) {
      const sampleCodes = unexpectedOrphans
        .slice(0, 5)
        .map((r) => r.registration.student.admissionNumber)
        .join(", ");
      throw new DomainError(
        `Consistency blocker: ${unexpectedOrphans.length} existing ExamStudentResult record(s) belong to cancelled, inactive, or deleted registrations (${sampleCodes}). Resolve unexpected records before recalculating.`
      );
    }

    const readinessList = subjects.map((subject) => {
      const subjectMarks = allMarks.filter(
        (m) => m.examSubjectId === subject.id
      );
      return {
        subjectCode: subject.subjectCode,
        readiness: evaluateSubjectMarksReadiness({
          registrations: activeRegistrations.map((r) => ({
            id: r.id,
            studentId: r.studentId,
            status: "REGISTERED" as const,
          })),
          marks: subjectMarks.map((m) => ({
            registrationId: m.registrationId,
            studentId: m.studentId,
            status: m.status as ExamMarkStatusValue,
            marksObtained:
              m.marksObtained !== null ? Number(m.marksObtained) : null,
            isDraft: m.isDraft,
          })),
        }),
      };
    });

    const policy = evaluateCalculateExamResultsPolicy({
      resultStatus: lockedExam.result_status,
      isActive: lockedExam.is_active,
      capabilities,
      subjectCount: subjects.length,
      activeRegistrationCount: activeRegistrations.length,
      unexpectedResultCount: unexpectedOrphans.length,
      readinessList,
    });

    if (!policy.allowed) {
      throw new DomainError(
        policy.reason ?? "Examination results cannot be calculated right now."
      );
    }

    const marksByRegId = new Map<string, Map<string, (typeof allMarks)[number]>>();
    for (const mark of allMarks) {
      if (!activeRegIds.has(mark.registrationId)) continue;
      let subjectMap = marksByRegId.get(mark.registrationId);
      if (!subjectMap) {
        subjectMap = new Map();
        marksByRegId.set(mark.registrationId, subjectMap);
      }
      subjectMap.set(mark.examSubjectId, mark);
    }

    const examWindow = {
      branchId: lockedExam.branch_id,
      academicYearId: lockedExam.academic_year_id,
      courseId: lockedExam.course_id,
      batchId: lockedExam.batch_id,
      startDateIso: toIsoDate(lockedExam.start_date),
      endDateIso: toIsoDate(lockedExam.end_date),
    };

    const existingRegIds = new Set(existingResults.map((r) => r.registrationId));
    const calculatedAt = new Date();

    let createdCount = 0;
    let updatedCount = 0;
    let passCount = 0;
    let failCount = 0;
    let absentCount = 0;
    let exemptCount = 0;

    for (const reg of activeRegistrations) {
      const stuMarks = marksByRegId.get(reg.id);
      if (!stuMarks) {
        throw new DomainError(
          `Missing submitted marks for student '${reg.student.admissionNumber}'.`
        );
      }

      const computed = computeStudentExamResult({
        subjects,
        marksBySubjectId: new Map(
          Array.from(stuMarks.entries()).map(([subjId, m]) => [
            subjId,
            {
              examSubjectId: subjId,
              status: m.status as ExamMarkStatusValue,
              marksObtained: m.marksObtained,
              isDraft: m.isDraft,
            },
          ])
        ),
      });

      const resolvedBatchId = resolveResultBatchIdForStudent(
        reg.student,
        examWindow
      );

      if (existingRegIds.has(reg.id)) {
        updatedCount += 1;
      } else {
        createdCount += 1;
      }

      if (computed.outcome === "PASS") passCount += 1;
      else if (computed.outcome === "FAIL") failCount += 1;
      else if (computed.outcome === "ABSENT") absentCount += 1;
      else if (computed.outcome === "EXEMPT") exemptCount += 1;

      await tx.examStudentResult.upsert({
        where: {
          examinationId_registrationId: {
            examinationId: lockedExam.id,
            registrationId: reg.id,
          },
        },
        update: {
          batchId: resolvedBatchId,
          totalObtained: computed.totalObtainedString,
          totalMaxMarks: computed.totalMaxMarksString,
          percentage: computed.percentageString,
          outcome: computed.outcome,
          evaluatedSubjectCount: computed.evaluatedSubjectCount,
          absentSubjectCount: computed.absentSubjectCount,
          exemptSubjectCount: computed.exemptSubjectCount,
          passedSubjectCount: computed.passedSubjectCount,
          failedSubjectCount: computed.failedSubjectCount,
          calculatedAt,
        },
        create: {
          examinationId: lockedExam.id,
          registrationId: reg.id,
          instituteId: ctx.instituteId,
          branchId: lockedExam.branch_id,
          academicYearId: lockedExam.academic_year_id,
          courseId: lockedExam.course_id,
          batchId: resolvedBatchId,
          studentId: reg.studentId,
          totalObtained: computed.totalObtainedString,
          totalMaxMarks: computed.totalMaxMarksString,
          percentage: computed.percentageString,
          outcome: computed.outcome,
          evaluatedSubjectCount: computed.evaluatedSubjectCount,
          absentSubjectCount: computed.absentSubjectCount,
          exemptSubjectCount: computed.exemptSubjectCount,
          passedSubjectCount: computed.passedSubjectCount,
          failedSubjectCount: computed.failedSubjectCount,
          calculatedAt,
        },
        select: { id: true },
      });
    }

    return {
      examinationId: lockedExam.id,
      examinationCode: lockedExam.code,
      branchId: lockedExam.branch_id,
      resultStatus: lockedExam.result_status,
      isRecalculation: existingResults.length > 0,
      calculatedCount: activeRegistrations.length,
      createdCount,
      updatedCount,
      passCount,
      failCount,
      absentCount,
      exemptCount,
      calculatedAt: calculatedAt.toISOString(),
    };
  });

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_RESULTS_CALCULATED",
    entityType: "Examination",
    entityId: txResult.examinationId,
    metadata: {
      examinationId: txResult.examinationId,
      examinationCode: txResult.examinationCode,
      resultStatus: txResult.resultStatus,
      isRecalculation: txResult.isRecalculation,
      calculatedCount: txResult.calculatedCount,
      createdCount: txResult.createdCount,
      updatedCount: txResult.updatedCount,
      passCount: txResult.passCount,
      failCount: txResult.failCount,
      absentCount: txResult.absentCount,
      exemptCount: txResult.exemptCount,
      calculatedAt: txResult.calculatedAt,
      reason: data.reason ?? null,
    },
  });

  return txResult;
}
