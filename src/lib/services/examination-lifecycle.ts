import "server-only";
import { headers } from "next/headers";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError } from "@/lib/auth/session";
import {
  canAccessBranch,
  hasNonPortalPermission,
  type AuthContext,
} from "@/lib/auth/scope";
import { DomainError } from "@/lib/db/status";
import { isValidUuid } from "@/lib/validations/ids";
import type { ExamResultStatusValue } from "@/lib/validations/stage4d";
import type { ExamMarkStatusValue } from "@/lib/validations/stage4d-phase5";
import type { ExamResultOutcomeValue } from "@/lib/validations/stage4d-phase5-results";
import {
  examResultsApproveSchema,
  examResultsPublishSchema,
  examResultsRejectApprovalSchema,
  examResultsReopenSchema,
} from "@/lib/validations/stage4d-phase6";
import { evaluateSubjectMarksReadiness } from "./examination-marks-scope";
import {
  lockExaminationLifecycleInTx,
  type LockedExaminationLifecycleRow,
} from "./examination-phase4";
import {
  computeStudentExamResult,
  evaluateExamResultsStaleness,
  resolveResultBatchIdForStudent,
} from "./examination-results-scope";
import {
  evaluateApprovalSeparationOfDuties,
  evaluateApproveExaminationPolicy,
  evaluatePublishExaminationPolicy,
  evaluateRejectAtApprovalPolicy,
  evaluateReopenExaminationPolicy,
  resolveExamLifecycleCapabilities,
  type LifecycleMetadataSnapshot,
  type SeparationOfDutiesEvidence,
} from "./examination-lifecycle-scope";

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function resolveAuditRequestContext(): Promise<{
  ipAddress: string | null;
  userAgent: string | null;
}> {
  try {
    const reqHeaders = await headers();
    const forwardedFor = reqHeaders.get("x-forwarded-for");
    const ipAddress =
      forwardedFor?.split(",")[0]?.trim() ?? reqHeaders.get("x-real-ip");
    const userAgent = reqHeaders.get("user-agent");
    return {
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ? userAgent.slice(0, 250) : null,
    };
  } catch {
    return { ipAddress: null, userAgent: null };
  }
}

export function assertNonPortalResultsApprover(
  ctx: Pick<AuthContext, "roles" | "permissions">
) {
  if (!hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_RESULTS_APPROVE)) {
    throw new AuthorizationError(
      "Forbidden: missing non-portal 'examinations:results_approve' permission.",
      403
    );
  }
}

export function assertNonPortalResultsPublisher(
  ctx: Pick<AuthContext, "roles" | "permissions">
) {
  if (!hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_RESULTS_PUBLISH)) {
    throw new AuthorizationError(
      "Forbidden: missing non-portal 'examinations:results_publish' permission.",
      403
    );
  }
}

function extractLifecycleMetadataSnapshot(
  lockedExam: LockedExaminationLifecycleRow
): LifecycleMetadataSnapshot {
  return {
    submittedById: lockedExam.submitted_by_id,
    submittedAt: lockedExam.submitted_at,
    reviewedById: lockedExam.reviewed_by_id,
    reviewedAt: lockedExam.reviewed_at,
    approvedById: lockedExam.approved_by_id,
    approvedAt: lockedExam.approved_at,
    publishedById: lockedExam.published_by_id,
    publishedAt: lockedExam.published_at,
  };
}

interface LockedSubjectValidationRow {
  id: string;
  subject_code: string;
  subject_name: string;
  max_marks: Prisma.Decimal | number | string;
  passing_marks: Prisma.Decimal | number | string;
  display_order: number;
}

interface LockedRegistrationIdRow {
  id: string;
}

interface LockedMarkValidationRow {
  id: string;
  exam_subject_id: string;
  registration_id: string;
  student_id: string;
  status: ExamMarkStatusValue;
  marks_obtained: Prisma.Decimal | number | string | null;
  is_draft: boolean;
  entered_by_id: string;
  submitted_by_id: string | null;
  last_corrected_by_id: string | null;
  last_corrected_at: Date | null;
  updated_at: Date;
}

interface LockedStudentResultValidationRow {
  id: string;
  registration_id: string;
  student_id: string;
  batch_id: string | null;
  total_obtained: Prisma.Decimal | number | string;
  total_max_marks: Prisma.Decimal | number | string;
  percentage: Prisma.Decimal | number | string | null;
  outcome: ExamResultOutcomeValue;
  evaluated_subject_count: number;
  absent_subject_count: number;
  exempt_subject_count: number;
  passed_subject_count: number;
  failed_subject_count: number;
  calculated_at: Date;
}

/**
 * Deterministically locks child calculation-relevant rows in ascending UUID order
 * (`exam_subjects -> exam_registrations -> exam_marks -> exam_student_results`)
 * under the already-held parent `examinations FOR UPDATE` lock to eliminate TOCTOU races.
 */
async function loadAndValidateLockedCalculationStateInTx(
  tx: Prisma.TransactionClient,
  lockedExam: LockedExaminationLifecycleRow,
  instituteId: string
) {
  const lockedSubjects = await tx.$queryRaw<LockedSubjectValidationRow[]>`
    SELECT
      "id",
      "subject_code",
      "subject_name",
      "max_marks",
      "passing_marks",
      "display_order"
    FROM "exam_subjects"
    WHERE "examination_id" = ${lockedExam.id}::uuid
      AND "institute_id" = ${instituteId}::uuid
    ORDER BY "id" ASC
    FOR UPDATE
  `;

  await tx.$queryRaw<LockedRegistrationIdRow[]>`
    SELECT "id"
    FROM "exam_registrations"
    WHERE "examination_id" = ${lockedExam.id}::uuid
      AND "institute_id" = ${instituteId}::uuid
    ORDER BY "id" ASC
    FOR UPDATE
  `;

  const lockedMarks = await tx.$queryRaw<LockedMarkValidationRow[]>`
    SELECT
      "id",
      "exam_subject_id",
      "registration_id",
      "student_id",
      "status"::text AS "status",
      "marks_obtained",
      "is_draft",
      "entered_by_id",
      "submitted_by_id",
      "last_corrected_by_id",
      "last_corrected_at",
      "updated_at"
    FROM "exam_marks"
    WHERE "examination_id" = ${lockedExam.id}::uuid
      AND "institute_id" = ${instituteId}::uuid
    ORDER BY "id" ASC
    FOR UPDATE
  `;

  const lockedResults = await tx.$queryRaw<LockedStudentResultValidationRow[]>`
    SELECT
      "id",
      "registration_id",
      "student_id",
      "batch_id",
      "total_obtained",
      "total_max_marks",
      "percentage",
      "outcome"::text AS "outcome",
      "evaluated_subject_count",
      "absent_subject_count",
      "exempt_subject_count",
      "passed_subject_count",
      "failed_subject_count",
      "calculated_at"
    FROM "exam_student_results"
    WHERE "examination_id" = ${lockedExam.id}::uuid
      AND "institute_id" = ${instituteId}::uuid
    ORDER BY "id" ASC
    FOR UPDATE
  `;

  const [activeRegistrations, correctionHistoryActors] = await Promise.all([
    tx.examRegistration.findMany({
      where: {
        examinationId: lockedExam.id,
        instituteId,
        branchId: lockedExam.branch_id,
        status: "REGISTERED",
        student: { deletedAt: null },
      },
      orderBy: [{ student: { admissionNumber: "asc" } }],
      select: {
        id: true,
        studentId: true,
        student: {
          select: {
            id: true,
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
    tx.examMarkCorrectionHistory.findMany({
      where: { examinationId: lockedExam.id },
      select: { correctedById: true },
    }),
  ]);

  const subjectInputs = [...lockedSubjects]
    .sort((a, b) => a.display_order - b.display_order)
    .map((s) => ({
      id: s.id,
      subjectCode: s.subject_code,
      subjectName: s.subject_name,
      maxMarks: s.max_marks,
      passingMarks: s.passing_marks,
      displayOrder: s.display_order,
    }));

  const activeRegIds = new Set(activeRegistrations.map((r) => r.id));
  const marksByRegId = new Map<string, Map<string, LockedMarkValidationRow>>();
  let latestActiveMarkUpdatedAt: Date | null = null;
  let latestActiveMarkCorrectedAt: Date | null = null;

  for (const m of lockedMarks) {
    if (!activeRegIds.has(m.registration_id)) continue;
    let subjMap = marksByRegId.get(m.registration_id);
    if (!subjMap) {
      subjMap = new Map();
      marksByRegId.set(m.registration_id, subjMap);
    }
    subjMap.set(m.exam_subject_id, m);

    if (
      latestActiveMarkUpdatedAt === null ||
      m.updated_at.getTime() > latestActiveMarkUpdatedAt.getTime()
    ) {
      latestActiveMarkUpdatedAt = m.updated_at;
    }
    if (
      m.last_corrected_at !== null &&
      (latestActiveMarkCorrectedAt === null ||
        m.last_corrected_at.getTime() > latestActiveMarkCorrectedAt.getTime())
    ) {
      latestActiveMarkCorrectedAt = m.last_corrected_at;
    }
  }

  const readinessList = subjectInputs.map((subj) => {
    const subjMarks = lockedMarks.filter((m) => m.exam_subject_id === subj.id);
    return {
      subjectCode: subj.subjectCode,
      readiness: evaluateSubjectMarksReadiness({
        registrations: activeRegistrations.map((r) => ({
          id: r.id,
          studentId: r.studentId,
          status: "REGISTERED" as const,
        })),
        marks: subjMarks.map((m) => ({
          registrationId: m.registration_id,
          studentId: m.student_id,
          status: m.status,
          marksObtained:
            m.marks_obtained !== null ? Number(m.marks_obtained) : null,
          isDraft: m.is_draft,
        })),
      }),
    };
  });

  const hasIncompleteOrDraftMarks = readinessList.some(
    (item) =>
      !item.readiness.isComplete ||
      item.readiness.missingCount > 0 ||
      item.readiness.draftCount > 0
  );

  const examWindow = {
    branchId: lockedExam.branch_id,
    academicYearId: lockedExam.academic_year_id,
    courseId: lockedExam.course_id,
    batchId: lockedExam.batch_id,
    startDateIso: toIsoDate(lockedExam.start_date),
    endDateIso: toIsoDate(lockedExam.end_date),
  };

  const staleness = evaluateExamResultsStaleness({
    persistedResults: lockedResults.map((r) => ({
      registrationId: r.registration_id,
      studentId: r.student_id,
      batchId: r.batch_id,
      totalObtained: r.total_obtained,
      totalMaxMarks: r.total_max_marks,
      percentage: r.percentage,
      outcome: r.outcome,
      evaluatedSubjectCount: r.evaluated_subject_count,
      absentSubjectCount: r.absent_subject_count,
      exemptSubjectCount: r.exempt_subject_count,
      passedSubjectCount: r.passed_subject_count,
      failedSubjectCount: r.failed_subject_count,
      calculatedAt: r.calculated_at,
    })),
    activeRegistrations: activeRegistrations.map((reg) => {
      const stuMarks = marksByRegId.get(reg.id) ?? new Map<string, LockedMarkValidationRow>();
      let isCompleteForStu = subjectInputs.length > 0;
      for (const subj of subjectInputs) {
        const m = stuMarks.get(subj.id);
        if (!m || m.is_draft || (m.status === "EVALUATED" && m.marks_obtained === null)) {
          isCompleteForStu = false;
          break;
        }
      }

      return {
        id: reg.id,
        studentId: reg.studentId,
        resolvedBatchId: resolveResultBatchIdForStudent(reg.student, examWindow),
        computedResult: isCompleteForStu
          ? computeStudentExamResult({
              subjects: subjectInputs,
              marksBySubjectId: new Map(
                Array.from(stuMarks.entries()).map(([subjId, m]) => [
                  subjId,
                  {
                    examSubjectId: subjId,
                    status: m.status,
                    marksObtained: m.marks_obtained,
                    isDraft: m.is_draft,
                  },
                ])
              ),
            })
          : null,
      };
    }),
    subjectCount: subjectInputs.length,
    hasIncompleteOrDraftMarks,
    latestActiveMarkUpdatedAt,
    latestActiveMarkCorrectedAt,
  });

  const sodEvidence: SeparationOfDutiesEvidence = {
    examinationSubmittedById: lockedExam.submitted_by_id,
    markParticipations: lockedMarks.map((m) => ({
      enteredById: m.entered_by_id,
      submittedById: m.submitted_by_id,
      lastCorrectedById: m.last_corrected_by_id,
    })),
    historicalCorrectionActorIds: correctionHistoryActors.map(
      (c) => c.correctedById
    ),
  };

  return {
    subjectCount: subjectInputs.length,
    activeRegistrationCount: activeRegistrations.length,
    persistedResultCount: lockedResults.length,
    hasIncompleteOrDraftMarks,
    staleness,
    sodEvidence,
  };
}

export async function approveExaminationResults(
  ctx: AuthContext,
  examinationId: string,
  reason?: string
) {
  assertNonPortalResultsApprover(ctx);
  const capabilities = resolveExamLifecycleCapabilities(ctx);

  const parsed = examResultsApproveSchema.safeParse({ examinationId, reason });
  if (!parsed.success) {
    throw new DomainError(
      parsed.error.issues[0]?.message ?? "Invalid approval request."
    );
  }
  const data = parsed.data;
  const reqMeta = await resolveAuditRequestContext();

  return prisma.$transaction(async (tx) => {
    const lockedExam = await lockExaminationLifecycleInTx(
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

    const lockedState = await loadAndValidateLockedCalculationStateInTx(
      tx,
      lockedExam,
      ctx.instituteId
    );

    const policy = evaluateApproveExaminationPolicy({
      actorUserId: ctx.userId,
      resultStatus: lockedExam.result_status,
      isActive: lockedExam.is_active,
      capabilities,
      metadata: extractLifecycleMetadataSnapshot(lockedExam),
      calculationState: lockedState.staleness.calculationState,
      subjectCount: lockedState.subjectCount,
      activeRegistrationCount: lockedState.activeRegistrationCount,
      unexpectedOrphanResultCount:
        lockedState.staleness.unexpectedOrphanRegistrationIds.length,
      hasIncompleteOrDraftMarks: lockedState.hasIncompleteOrDraftMarks,
      sodEvidence: lockedState.sodEvidence,
    });

    if (!policy.allowed) {
      throw new DomainError(
        policy.reason ?? "Examination results cannot be approved in this state."
      );
    }

    const now = new Date();
    const transitionReason =
      data.reason ?? "Calculated examination results approved.";

    const updated = await tx.examination.update({
      where: { id: lockedExam.id },
      data: {
        resultStatus: "APPROVED",
        approvedById: ctx.userId,
        approvedAt: now,
        lastDecisionReason: transitionReason,
      },
      select: {
        id: true,
        code: true,
        branchId: true,
        resultStatus: true,
        approvedAt: true,
      },
    });

    const transition = await tx.examStatusTransitionHistory.create({
      data: {
        examinationId: lockedExam.id,
        previousStatus: lockedExam.result_status,
        newStatus: "APPROVED",
        reason: transitionReason,
        actedById: ctx.userId,
        actedAt: now,
      },
      select: { id: true },
    });

    await tx.auditLog.create({
      data: {
        instituteId: ctx.instituteId,
        branchId: updated.branchId,
        actorUserId: ctx.userId,
        actorEmail: ctx.email,
        actorRole: ctx.roles.join(","),
        action: "EXAM_RESULTS_APPROVED",
        entityType: "Examination",
        entityId: updated.id,
        metadata: {
          examinationId: updated.id,
          examinationCode: updated.code,
          previousStatus: lockedExam.result_status,
          newStatus: "APPROVED",
          transitionId: transition.id,
          approvedAt: now.toISOString(),
          resultCount: lockedState.persistedResultCount,
          reason: data.reason ?? null,
        },
        ipAddress: reqMeta.ipAddress,
        userAgent: reqMeta.userAgent,
      },
    });

    return {
      examinationId: updated.id,
      examinationCode: updated.code,
      branchId: updated.branchId,
      previousStatus: lockedExam.result_status,
      resultStatus: updated.resultStatus as ExamResultStatusValue,
      approvedAt: now.toISOString(),
      transitionId: transition.id,
      resultCount: lockedState.persistedResultCount,
    };
  });
}

export async function rejectExaminationResultsAtApproval(
  ctx: AuthContext,
  examinationId: string,
  reason: string
) {
  assertNonPortalResultsApprover(ctx);
  const capabilities = resolveExamLifecycleCapabilities(ctx);

  const parsed = examResultsRejectApprovalSchema.safeParse({
    examinationId,
    reason,
  });
  if (!parsed.success) {
    throw new DomainError(
      parsed.error.issues[0]?.message ??
        "A rejection reason between 3 and 300 characters is mandatory."
    );
  }
  const data = parsed.data;
  const reqMeta = await resolveAuditRequestContext();

  return prisma.$transaction(async (tx) => {
    const lockedExam = await lockExaminationLifecycleInTx(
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

    const policy = evaluateRejectAtApprovalPolicy({
      resultStatus: lockedExam.result_status,
      isActive: lockedExam.is_active,
      capabilities,
      metadata: extractLifecycleMetadataSnapshot(lockedExam),
      reason: data.reason,
    });

    if (!policy.allowed) {
      throw new DomainError(
        policy.reason ?? "Examination results cannot be rejected right now."
      );
    }

    const now = new Date();
    const updated = await tx.examination.update({
      where: { id: lockedExam.id },
      data: {
        resultStatus: "RETURNED_FOR_CORRECTION",
        lastDecisionReason: data.reason,
      },
      select: {
        id: true,
        code: true,
        branchId: true,
        resultStatus: true,
      },
    });

    const transition = await tx.examStatusTransitionHistory.create({
      data: {
        examinationId: lockedExam.id,
        previousStatus: lockedExam.result_status,
        newStatus: "RETURNED_FOR_CORRECTION",
        reason: `Approval Rejected: ${data.reason}`,
        actedById: ctx.userId,
        actedAt: now,
      },
      select: { id: true },
    });

    await tx.auditLog.create({
      data: {
        instituteId: ctx.instituteId,
        branchId: updated.branchId,
        actorUserId: ctx.userId,
        actorEmail: ctx.email,
        actorRole: ctx.roles.join(","),
        action: "EXAM_RESULTS_APPROVAL_REJECTED",
        entityType: "Examination",
        entityId: updated.id,
        metadata: {
          examinationId: updated.id,
          examinationCode: updated.code,
          previousStatus: lockedExam.result_status,
          newStatus: "RETURNED_FOR_CORRECTION",
          transitionId: transition.id,
          rejectedAt: now.toISOString(),
          reason: data.reason,
        },
        ipAddress: reqMeta.ipAddress,
        userAgent: reqMeta.userAgent,
      },
    });

    return {
      examinationId: updated.id,
      examinationCode: updated.code,
      branchId: updated.branchId,
      previousStatus: lockedExam.result_status,
      resultStatus: updated.resultStatus as ExamResultStatusValue,
      rejectedAt: now.toISOString(),
      transitionId: transition.id,
      reason: data.reason,
    };
  });
}

export async function publishExaminationResults(
  ctx: AuthContext,
  examinationId: string,
  reason?: string
) {
  assertNonPortalResultsPublisher(ctx);
  const capabilities = resolveExamLifecycleCapabilities(ctx);

  const parsed = examResultsPublishSchema.safeParse({ examinationId, reason });
  if (!parsed.success) {
    throw new DomainError(
      parsed.error.issues[0]?.message ?? "Invalid publication request."
    );
  }
  const data = parsed.data;
  const reqMeta = await resolveAuditRequestContext();

  return prisma.$transaction(async (tx) => {
    const lockedExam = await lockExaminationLifecycleInTx(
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

    const lockedState = await loadAndValidateLockedCalculationStateInTx(
      tx,
      lockedExam,
      ctx.instituteId
    );

    const policy = evaluatePublishExaminationPolicy({
      resultStatus: lockedExam.result_status,
      isActive: lockedExam.is_active,
      capabilities,
      metadata: extractLifecycleMetadataSnapshot(lockedExam),
      calculationState: lockedState.staleness.calculationState,
      subjectCount: lockedState.subjectCount,
      activeRegistrationCount: lockedState.activeRegistrationCount,
      unexpectedOrphanResultCount:
        lockedState.staleness.unexpectedOrphanRegistrationIds.length,
      hasIncompleteOrDraftMarks: lockedState.hasIncompleteOrDraftMarks,
    });

    if (!policy.allowed) {
      throw new DomainError(
        policy.reason ?? "Examination results cannot be published in this state."
      );
    }

    const now = new Date();
    const transitionReason =
      data.reason ?? "Approved examination results published to portals.";

    const updated = await tx.examination.update({
      where: { id: lockedExam.id },
      data: {
        resultStatus: "PUBLISHED",
        publishedById: ctx.userId,
        publishedAt: now,
        lastDecisionReason: transitionReason,
      },
      select: {
        id: true,
        code: true,
        branchId: true,
        resultStatus: true,
        publishedAt: true,
      },
    });

    const transition = await tx.examStatusTransitionHistory.create({
      data: {
        examinationId: lockedExam.id,
        previousStatus: lockedExam.result_status,
        newStatus: "PUBLISHED",
        reason: transitionReason,
        actedById: ctx.userId,
        actedAt: now,
      },
      select: { id: true },
    });

    await tx.auditLog.create({
      data: {
        instituteId: ctx.instituteId,
        branchId: updated.branchId,
        actorUserId: ctx.userId,
        actorEmail: ctx.email,
        actorRole: ctx.roles.join(","),
        action: "EXAM_RESULTS_PUBLISHED",
        entityType: "Examination",
        entityId: updated.id,
        metadata: {
          examinationId: updated.id,
          examinationCode: updated.code,
          previousStatus: lockedExam.result_status,
          newStatus: "PUBLISHED",
          transitionId: transition.id,
          publishedAt: now.toISOString(),
          publishedResultCount: lockedState.persistedResultCount,
          reason: data.reason ?? null,
        },
        ipAddress: reqMeta.ipAddress,
        userAgent: reqMeta.userAgent,
      },
    });

    return {
      examinationId: updated.id,
      examinationCode: updated.code,
      branchId: updated.branchId,
      previousStatus: lockedExam.result_status,
      resultStatus: updated.resultStatus as ExamResultStatusValue,
      publishedAt: now.toISOString(),
      transitionId: transition.id,
      publishedResultCount: lockedState.persistedResultCount,
    };
  });
}

export async function reopenPublishedExaminationResults(
  ctx: AuthContext,
  examinationId: string,
  reason: string
) {
  assertNonPortalResultsPublisher(ctx);
  const capabilities = resolveExamLifecycleCapabilities(ctx);

  const parsed = examResultsReopenSchema.safeParse({ examinationId, reason });
  if (!parsed.success) {
    throw new DomainError(
      parsed.error.issues[0]?.message ??
        "A reopening reason between 3 and 300 characters is mandatory."
    );
  }
  const data = parsed.data;
  const reqMeta = await resolveAuditRequestContext();

  return prisma.$transaction(async (tx) => {
    const lockedExam = await lockExaminationLifecycleInTx(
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

    const policy = evaluateReopenExaminationPolicy({
      resultStatus: lockedExam.result_status,
      capabilities,
      metadata: extractLifecycleMetadataSnapshot(lockedExam),
      reason: data.reason,
    });

    if (!policy.allowed) {
      throw new DomainError(
        policy.reason ??
          "Only published examinations with valid governance records can be reopened."
      );
    }

    const now = new Date();
    const updated = await tx.examination.update({
      where: { id: lockedExam.id },
      data: {
        resultStatus: "RETURNED_FOR_CORRECTION",
        approvedById: null,
        approvedAt: null,
        publishedById: null,
        publishedAt: null,
        lastDecisionReason: data.reason,
      },
      select: {
        id: true,
        code: true,
        branchId: true,
        resultStatus: true,
      },
    });

    const transition = await tx.examStatusTransitionHistory.create({
      data: {
        examinationId: lockedExam.id,
        previousStatus: lockedExam.result_status,
        newStatus: "RETURNED_FOR_CORRECTION",
        reason: `Published Results Reopened: ${data.reason}`,
        actedById: ctx.userId,
        actedAt: now,
      },
      select: { id: true },
    });

    await tx.auditLog.create({
      data: {
        instituteId: ctx.instituteId,
        branchId: updated.branchId,
        actorUserId: ctx.userId,
        actorEmail: ctx.email,
        actorRole: ctx.roles.join(","),
        action: "EXAM_RESULTS_REOPENED",
        entityType: "Examination",
        entityId: updated.id,
        metadata: {
          examinationId: updated.id,
          examinationCode: updated.code,
          previousStatus: lockedExam.result_status,
          newStatus: "RETURNED_FOR_CORRECTION",
          transitionId: transition.id,
          reopenedAt: now.toISOString(),
          previousApprovedById: lockedExam.approved_by_id,
          previousApprovedAt: lockedExam.approved_at
            ? lockedExam.approved_at.toISOString()
            : null,
          previousPublishedById: lockedExam.published_by_id,
          previousPublishedAt: lockedExam.published_at
            ? lockedExam.published_at.toISOString()
            : null,
          reason: data.reason,
        },
        ipAddress: reqMeta.ipAddress,
        userAgent: reqMeta.userAgent,
      },
    });

    return {
      examinationId: updated.id,
      examinationCode: updated.code,
      branchId: updated.branchId,
      previousStatus: lockedExam.result_status,
      resultStatus: updated.resultStatus as ExamResultStatusValue,
      reopenedAt: now.toISOString(),
      transitionId: transition.id,
      reason: data.reason,
    };
  });
}

export interface ExamStatusTransitionDto {
  id: string;
  previousStatus: ExamResultStatusValue;
  newStatus: ExamResultStatusValue;
  reason: string | null;
  actedAt: string;
  actedBy: { id: string; fullName: string; email: string };
}

export interface ExamLifecycleGovernanceContext {
  statusTransitions: ExamStatusTransitionDto[];
  separationOfDuties: {
    allowed: boolean;
    participatedRoles: string[];
    reason?: string;
  };
}

/**
 * Loads immutable ExamStatusTransitionHistory timeline and evaluates whether the current actor
 * has any Separation-of-Duties participation blocker for approval governance UI.
 */
export async function getExaminationLifecycleGovernanceContext(
  ctx: AuthContext,
  examinationId: string
): Promise<ExamLifecycleGovernanceContext | null> {
  if (
    !hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_VIEW) ||
    !isValidUuid(examinationId)
  ) {
    return null;
  }

  const examination = await prisma.examination.findUnique({
    where: { id: examinationId },
    select: {
      id: true,
      instituteId: true,
      branchId: true,
      submittedById: true,
    },
  });

  if (
    !examination ||
    examination.instituteId !== ctx.instituteId ||
    !canAccessBranch(ctx, examination.branchId)
  ) {
    return null;
  }

  const [transitions, markParticipations, correctionActors] = await Promise.all(
    [
      prisma.examStatusTransitionHistory.findMany({
        where: { examinationId: examination.id },
        orderBy: [{ actedAt: "desc" }],
        select: {
          id: true,
          previousStatus: true,
          newStatus: true,
          reason: true,
          actedAt: true,
          actedBy: { select: { id: true, fullName: true, email: true } },
        },
      }),
      prisma.examMark.findMany({
        where: {
          examinationId: examination.id,
          instituteId: ctx.instituteId,
        },
        select: {
          enteredById: true,
          submittedById: true,
          lastCorrectedById: true,
        },
      }),
      prisma.examMarkCorrectionHistory.findMany({
        where: { examinationId: examination.id },
        select: { correctedById: true },
      }),
    ]
  );

  const sod = evaluateApprovalSeparationOfDuties({
    actorUserId: ctx.userId,
    evidence: {
      examinationSubmittedById: examination.submittedById,
      markParticipations,
      historicalCorrectionActorIds: correctionActors.map((c) => c.correctedById),
    },
  });

  return {
    statusTransitions: transitions.map((t) => ({
      id: t.id,
      previousStatus: t.previousStatus as ExamResultStatusValue,
      newStatus: t.newStatus as ExamResultStatusValue,
      reason: t.reason,
      actedAt: t.actedAt.toISOString(),
      actedBy: t.actedBy,
    })),
    separationOfDuties: sod,
  };
}
