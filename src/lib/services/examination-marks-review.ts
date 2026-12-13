import "server-only";
import type { Prisma } from "@prisma/client";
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
  ExamRegistrationStatusValue,
  ExamResultStatusValue,
} from "@/lib/validations/stage4d";
import {
  examMarkCorrectionSchema,
  examMarksSubmitSchema,
  examReturnForCorrectionSchema,
  examStartReviewSchema,
  validateMarksAgainstSubjectMax,
  type ExamMarkCorrectionInput,
  type ExamMarkStatusValue,
} from "@/lib/validations/stage4d-phase5";
import {
  lockExaminationInTx,
  type LockedExaminationRow,
} from "./examination-phase4";
import {
  lockExamSubjectInTx,
  type LockedExamSubjectRow,
} from "./examination-marks";
import {
  evaluateExamMarkEditPolicy,
  evaluateOptimisticMarkVersion,
  evaluateResubmitReturnedMarksPolicy,
  evaluateReturnForCorrectionPolicy,
  evaluateStartMarksReviewPolicy,
  evaluateSubjectMarksReadiness,
  resolveExamMarksActorCapabilities,
} from "./examination-marks-scope";

interface LockedTargetExamMarkRow {
  id: string;
  examination_id: string;
  exam_subject_id: string;
  registration_id: string;
  institute_id: string;
  student_id: string;
  status: ExamMarkStatusValue;
  marks_obtained: Prisma.Decimal | number | string | null;
  remarks: string | null;
  is_draft: boolean;
  updated_at: Date;
}

interface LockedSubjectMarkSnapshotRow {
  id: string;
  exam_subject_id: string;
  registration_id: string;
  student_id: string;
  status: ExamMarkStatusValue;
  marks_obtained: Prisma.Decimal | number | string | null;
  is_draft: boolean;
}

export interface ExamMarkCorrectionHistoryDto {
  id: string;
  examMarkId: string;
  examinationId: string;
  examSubjectId: string;
  subjectCode: string;
  subjectName: string;
  studentId: string;
  admissionNumber: string;
  rollNumber: string | null;
  studentName: string;
  previousMarks: number | null;
  newMarks: number | null;
  previousStatus: ExamMarkStatusValue;
  newStatus: ExamMarkStatusValue;
  reason: string;
  correctedBy: { id: string; fullName: string; email: string };
  correctedAt: string;
}

export function assertNonPortalMarksReviewer(
  ctx: Pick<AuthContext, "roles" | "permissions">
) {
  if (!hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_RESULTS_REVIEW)) {
    throw new AuthorizationError(
      "Forbidden: missing non-portal examination review permission.",
      403
    );
  }
}

export function assertNonPortalMarksCorrector(
  ctx: Pick<AuthContext, "roles" | "permissions">
) {
  if (!hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_MARKS_CORRECT)) {
    throw new AuthorizationError(
      "Forbidden: missing non-portal examination marks-correction permission.",
      403
    );
  }
}

async function loadAndValidateExamSubjectMarksCompletenessInTx(
  tx: Prisma.TransactionClient,
  lockedExam: LockedExaminationRow,
  instituteId: string
) {
  // Top-down lock order: Examination (already locked) -> ExamSubject -> ExamMark
  const lockedSubjects = await tx.$queryRaw<LockedExamSubjectRow[]>`
    SELECT
      "id",
      "examination_id",
      "institute_id",
      "subject_code",
      "subject_name",
      "max_marks",
      "passing_marks"
    FROM "exam_subjects"
    WHERE "examination_id" = ${lockedExam.id}::uuid
      AND "institute_id" = ${instituteId}::uuid
    ORDER BY "id" ASC
    FOR UPDATE
  `;

  const [activeRegistrations, lockedMarks] = await Promise.all([
    tx.examRegistration.findMany({
      where: {
        examinationId: lockedExam.id,
        instituteId,
        branchId: lockedExam.branch_id,
        status: "REGISTERED",
        student: { deletedAt: null },
      },
      select: {
        id: true,
        studentId: true,
        status: true,
      },
    }),
    tx.$queryRaw<LockedSubjectMarkSnapshotRow[]>`
      SELECT
        "id",
        "exam_subject_id",
        "registration_id",
        "student_id",
        "status"::text AS "status",
        "marks_obtained",
        "is_draft"
      FROM "exam_marks"
      WHERE "examination_id" = ${lockedExam.id}::uuid
        AND "institute_id" = ${instituteId}::uuid
      ORDER BY "id" ASC
      FOR UPDATE
    `,
  ]);

  const subjectReadinessList = lockedSubjects.map((subj) => {
    const subjMarks = lockedMarks.filter((m) => m.exam_subject_id === subj.id);
    return {
      subjectId: subj.id,
      subjectCode: subj.subject_code,
      readiness: evaluateSubjectMarksReadiness({
        registrations: activeRegistrations.map((r) => ({
          id: r.id,
          studentId: r.studentId,
          status: r.status as ExamRegistrationStatusValue,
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

  return {
    lockedSubjects,
    activeRegistrations,
    lockedMarks,
    subjectReadinessList,
  };
}

export async function startExaminationMarksReview(
  ctx: AuthContext,
  examinationId: string,
  reason?: string
) {
  assertNonPortalMarksReviewer(ctx);
  const caps = resolveExamMarksActorCapabilities(ctx);

  const parsed = examStartReviewSchema.safeParse({ examinationId, reason });
  if (!parsed.success) {
    throw new DomainError(
      parsed.error.issues[0]?.message ?? "Invalid review start request."
    );
  }
  const data = parsed.data;

  const txResult = await prisma.$transaction(async (tx) => {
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

    const policy = evaluateStartMarksReviewPolicy({
      resultStatus: lockedExam.result_status,
      capabilities: caps,
    });
    if (!policy.allowed) {
      throw new DomainError(
        policy.reason ?? "Examination review cannot start in current status."
      );
    }

    if (!lockedExam.is_active) {
      throw new DomainError("Cannot review marks for an inactive examination.");
    }

    const { subjectReadinessList } =
      await loadAndValidateExamSubjectMarksCompletenessInTx(
        tx,
        lockedExam,
        ctx.instituteId
      );

    if (subjectReadinessList.length === 0) {
      throw new DomainError(
        "Cannot start review for an examination with no subjects."
      );
    }

    const incompleteSubjects = subjectReadinessList.filter(
      (s) =>
        s.readiness.registeredCount === 0 ||
        !s.readiness.isComplete ||
        s.readiness.progressStatus !== "SUBMITTED"
    );
    if (incompleteSubjects.length > 0) {
      const codes = incompleteSubjects.map((s) => s.subjectCode).join(", ");
      throw new DomainError(
        `Cannot start review: subjects have missing or unsubmitted marks (${codes}).`
      );
    }

    const now = new Date();
    const transitionReason =
      data.reason ?? "Examination marks review started.";

    const updated = await tx.examination.update({
      where: { id: lockedExam.id },
      data: {
        resultStatus: "UNDER_REVIEW",
        reviewedById: ctx.userId,
        reviewedAt: now,
        ...(data.reason ? { lastDecisionReason: data.reason } : {}),
      },
      select: {
        id: true,
        code: true,
        branchId: true,
        resultStatus: true,
        reviewedAt: true,
      },
    });

    const transition = await tx.examStatusTransitionHistory.create({
      data: {
        examinationId: lockedExam.id,
        previousStatus: lockedExam.result_status,
        newStatus: "UNDER_REVIEW",
        reason: transitionReason,
        actedById: ctx.userId,
        actedAt: now,
      },
      select: { id: true },
    });

    return {
      examinationId: updated.id,
      examinationCode: updated.code,
      branchId: updated.branchId,
      previousStatus: lockedExam.result_status,
      resultStatus: updated.resultStatus as ExamResultStatusValue,
      reviewedAt: now.toISOString(),
      transitionId: transition.id,
    };
  });

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_MARKS_REVIEW_STARTED",
    entityType: "Examination",
    entityId: txResult.examinationId,
    metadata: {
      examinationId: txResult.examinationId,
      examinationCode: txResult.examinationCode,
      previousStatus: txResult.previousStatus,
      newStatus: txResult.resultStatus,
      transitionId: txResult.transitionId,
      reviewedAt: txResult.reviewedAt,
    },
  });

  return txResult;
}

export async function returnExaminationMarksForCorrection(
  ctx: AuthContext,
  examinationId: string,
  reason: string
) {
  assertNonPortalMarksReviewer(ctx);
  const caps = resolveExamMarksActorCapabilities(ctx);

  const parsed = examReturnForCorrectionSchema.safeParse({
    examinationId,
    reason,
  });
  if (!parsed.success) {
    throw new DomainError(
      parsed.error.issues[0]?.message ??
        "A return-for-correction reason between 3 and 300 characters is required."
    );
  }
  const data = parsed.data;

  const txResult = await prisma.$transaction(async (tx) => {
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

    const policy = evaluateReturnForCorrectionPolicy({
      resultStatus: lockedExam.result_status,
      capabilities: caps,
      reason: data.reason,
    });
    if (!policy.allowed) {
      throw new DomainError(
        policy.reason ??
          "Examination cannot be returned for correction in its current status."
      );
    }

    const now = new Date();

    // Preserve all existing marks and their isDraft = false state untouched
    const updated = await tx.examination.update({
      where: { id: lockedExam.id },
      data: {
        resultStatus: "RETURNED_FOR_CORRECTION",
        reviewedById: ctx.userId,
        reviewedAt: now,
        lastDecisionReason: data.reason,
      },
      select: {
        id: true,
        code: true,
        branchId: true,
        resultStatus: true,
        lastDecisionReason: true,
      },
    });

    const transition = await tx.examStatusTransitionHistory.create({
      data: {
        examinationId: lockedExam.id,
        previousStatus: lockedExam.result_status,
        newStatus: "RETURNED_FOR_CORRECTION",
        reason: data.reason,
        actedById: ctx.userId,
        actedAt: now,
      },
      select: { id: true },
    });

    return {
      examinationId: updated.id,
      examinationCode: updated.code,
      branchId: updated.branchId,
      previousStatus: lockedExam.result_status,
      resultStatus: updated.resultStatus as ExamResultStatusValue,
      reason: data.reason,
      transitionId: transition.id,
      returnedAt: now.toISOString(),
    };
  });

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_MARKS_RETURNED_FOR_CORRECTION",
    entityType: "Examination",
    entityId: txResult.examinationId,
    metadata: {
      examinationId: txResult.examinationId,
      examinationCode: txResult.examinationCode,
      previousStatus: txResult.previousStatus,
      newStatus: txResult.resultStatus,
      reason: txResult.reason,
      transitionId: txResult.transitionId,
    },
  });

  return txResult;
}

export async function correctSubmittedExamMark(
  ctx: AuthContext,
  input: ExamMarkCorrectionInput
) {
  assertNonPortalMarksCorrector(ctx);
  const caps = resolveExamMarksActorCapabilities(ctx);

  const parsed = examMarkCorrectionSchema.safeParse(input);
  if (!parsed.success) {
    throw new DomainError(
      parsed.error.issues[0]?.message ?? "Invalid mark correction request."
    );
  }
  const data = parsed.data;

  if (!data.expectedUpdatedAt) {
    throw new DomainError(
      "Expected updatedAt version token is required to correct submitted marks."
    );
  }

  const txResult = await prisma.$transaction(async (tx) => {
    // 1. Lock parent Examination row FOR UPDATE
    const lockedExam = await lockExaminationInTx(
      tx,
      data.examinationId,
      ctx.instituteId
    );

    // 2. Verify branch access
    if (!canAccessBranch(ctx, lockedExam.branch_id)) {
      throw new AuthorizationError(
        "Forbidden: you do not have access to this examination's branch.",
        403
      );
    }

    // Hard-block APPROVED, PUBLISHED, and DRAFT
    if (
      lockedExam.result_status !== "MARKS_SUBMITTED" &&
      lockedExam.result_status !== "UNDER_REVIEW" &&
      lockedExam.result_status !== "RETURNED_FOR_CORRECTION"
    ) {
      throw new DomainError(
        `Submitted mark correction is not permitted when examination status is '${lockedExam.result_status}'.`
      );
    }

    // 3. Lock relevant ExamSubject row FOR UPDATE
    const lockedSubject = await lockExamSubjectInTx(
      tx,
      data.examSubjectId,
      lockedExam.id,
      ctx.instituteId
    );
    const subjectMaxMarks = Number(lockedSubject.max_marks);

    // 4. Lock target ExamMark row FOR UPDATE
    const markRows = await tx.$queryRaw<LockedTargetExamMarkRow[]>`
      SELECT
        "id",
        "examination_id",
        "exam_subject_id",
        "registration_id",
        "institute_id",
        "student_id",
        "status"::text AS "status",
        "marks_obtained",
        "remarks",
        "is_draft",
        "updated_at"
      FROM "exam_marks"
      WHERE "id" = ${data.markId}::uuid
        AND "examination_id" = ${lockedExam.id}::uuid
        AND "exam_subject_id" = ${lockedSubject.id}::uuid
        AND "institute_id" = ${ctx.instituteId}::uuid
      FOR UPDATE
    `;

    const lockedMark = markRows[0];
    // 5. Verify mark belongs to selected examination, subject, and institute
    if (
      !lockedMark ||
      lockedMark.examination_id !== lockedExam.id ||
      lockedMark.exam_subject_id !== lockedSubject.id ||
      lockedMark.institute_id !== ctx.instituteId
    ) {
      throw new DomainError(
        "Mark record not found for the selected examination and subject."
      );
    }

    // 6-7. Verify corresponding ExamRegistration is REGISTERED and student is active/non-deleted in institute
    const registration = await tx.examRegistration.findUnique({
      where: { id: lockedMark.registration_id },
      select: {
        id: true,
        examinationId: true,
        instituteId: true,
        studentId: true,
        status: true,
        student: {
          select: {
            id: true,
            instituteId: true,
            deletedAt: true,
          },
        },
      },
    });

    if (
      !registration ||
      registration.instituteId !== ctx.instituteId ||
      registration.examinationId !== lockedExam.id ||
      registration.studentId !== lockedMark.student_id
    ) {
      throw new DomainError("Associated examination registration not found.");
    }
    if (registration.status !== "REGISTERED") {
      throw new DomainError(
        "Cannot correct marks for a cancelled examination registration."
      );
    }
    if (
      registration.student.instituteId !== ctx.instituteId ||
      registration.student.deletedAt !== null
    ) {
      throw new DomainError(
        "Cannot correct marks for a deleted or foreign-institute student."
      );
    }

    // 8. Verify optimistic concurrency version token
    const versionCheck = evaluateOptimisticMarkVersion({
      existingUpdatedAt: lockedMark.updated_at,
      expectedUpdatedAt: data.expectedUpdatedAt,
    });
    if (!versionCheck.valid) {
      throw new DomainError(
        versionCheck.reason ??
          "Mark record was modified concurrently. Refresh before applying a correction."
      );
    }

    // 9. Verify current mark is submitted (not an ordinary draft)
    if (lockedMark.is_draft) {
      throw new DomainError(
        "Only submitted marks (isDraft = false) can be corrected via the correction workflow."
      );
    }

    // 10. Validate proposed marks against policy and subject maximum
    const editPolicy = evaluateExamMarkEditPolicy({
      resultStatus: lockedExam.result_status,
      operation: "CORRECT",
      capabilities: caps,
      subjectMaxMarks,
      candidateMark: {
        status: data.status,
        marksObtained: data.marksObtained,
        existingIsDraft: lockedMark.is_draft,
      },
      correctionReason: data.reason,
    });
    if (!editPolicy.allowed) {
      throw new DomainError(
        editPolicy.reason ?? "Submitted mark correction is not permitted."
      );
    }

    const maxCheck = validateMarksAgainstSubjectMax(
      data.marksObtained,
      subjectMaxMarks
    );
    if (!maxCheck.valid) {
      throw new DomainError(maxCheck.reason ?? "Marks exceed subject maximum.");
    }

    // 11. Capture previous marks, status, and remarks from locked DB row
    const previousMarks =
      lockedMark.marks_obtained !== null
        ? Number(lockedMark.marks_obtained)
        : null;
    const previousStatus = lockedMark.status;
    const previousRemarks = lockedMark.remarks;
    const nextRemarks = data.remarks ?? null;
    const now = new Date();

    // 12. Insert one immutable ExamMarkCorrectionHistory row (actual deployed columns only)
    const historyRow = await tx.examMarkCorrectionHistory.create({
      data: {
        examMarkId: lockedMark.id,
        examinationId: lockedExam.id,
        examSubjectId: lockedSubject.id,
        studentId: lockedMark.student_id,
        previousMarks,
        newMarks: data.marksObtained,
        previousStatus,
        newStatus: data.status,
        reason: data.reason,
        correctedById: ctx.userId,
        correctedAt: now,
      },
      select: { id: true },
    });

    // 13-14. Update ExamMark while preserving isDraft = false
    const updatedMark = await tx.examMark.update({
      where: { id: lockedMark.id },
      data: {
        status: data.status,
        marksObtained: data.marksObtained,
        remarks: nextRemarks,
        isDraft: false,
        lastCorrectedById: ctx.userId,
        lastCorrectionReason: data.reason,
        lastCorrectedAt: now,
      },
      select: {
        id: true,
        examinationId: true,
        examSubjectId: true,
        studentId: true,
        status: true,
        marksObtained: true,
        remarks: true,
        isDraft: true,
        lastCorrectionReason: true,
        lastCorrectedAt: true,
        updatedAt: true,
      },
    });

    return {
      examinationCode: lockedExam.code,
      branchId: lockedExam.branch_id,
      subjectCode: lockedSubject.subject_code,
      historyId: historyRow.id,
      previousMarks,
      previousStatus,
      previousRemarks,
      newRemarks: nextRemarks,
      reason: data.reason,
      mark: {
        id: updatedMark.id,
        examinationId: updatedMark.examinationId,
        examSubjectId: updatedMark.examSubjectId,
        studentId: updatedMark.studentId,
        status: updatedMark.status as ExamMarkStatusValue,
        marksObtained:
          updatedMark.marksObtained !== null
            ? Number(updatedMark.marksObtained)
            : null,
        remarks: updatedMark.remarks,
        isDraft: updatedMark.isDraft,
        lastCorrectionReason: updatedMark.lastCorrectionReason,
        lastCorrectedAt: updatedMark.lastCorrectedAt
          ? updatedMark.lastCorrectedAt.toISOString()
          : null,
        updatedAt: updatedMark.updatedAt.toISOString(),
      },
    };
  });

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_MARK_CORRECTED",
    entityType: "ExamMark",
    entityId: txResult.mark.id,
    metadata: {
      examinationId: data.examinationId,
      examinationCode: txResult.examinationCode,
      examSubjectId: data.examSubjectId,
      subjectCode: txResult.subjectCode,
      examMarkId: txResult.mark.id,
      studentId: txResult.mark.studentId,
      historyId: txResult.historyId,
      previousStatus: txResult.previousStatus,
      newStatus: txResult.mark.status,
      previousMarks: txResult.previousMarks,
      newMarks: txResult.mark.marksObtained,
      previousRemarks: txResult.previousRemarks,
      newRemarks: txResult.newRemarks,
      reason: txResult.reason,
    },
  });

  return {
    historyId: txResult.historyId,
    mark: txResult.mark,
  };
}

export async function resubmitReturnedExaminationMarks(
  ctx: AuthContext,
  examinationId: string,
  reason?: string
) {
  assertNonPortalMarksCorrector(ctx);
  const caps = resolveExamMarksActorCapabilities(ctx);

  const parsed = examMarksSubmitSchema.safeParse({ examinationId, reason });
  if (!parsed.success) {
    throw new DomainError(
      parsed.error.issues[0]?.message ?? "Invalid resubmission request."
    );
  }
  const data = parsed.data;

  const txResult = await prisma.$transaction(async (tx) => {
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

    const { subjectReadinessList, activeRegistrations } =
      await loadAndValidateExamSubjectMarksCompletenessInTx(
        tx,
        lockedExam,
        ctx.instituteId
      );

    const policy = evaluateResubmitReturnedMarksPolicy({
      resultStatus: lockedExam.result_status,
      isActive: lockedExam.is_active,
      capabilities: caps,
      subjects: subjectReadinessList,
    });
    if (!policy.allowed) {
      throw new DomainError(
        policy.reason ?? "Returned examination marks cannot be resubmitted."
      );
    }

    const now = new Date();
    const transitionReason =
      data.reason ?? "Corrected examination marks resubmitted for review.";

    const updated = await tx.examination.update({
      where: { id: lockedExam.id },
      data: {
        resultStatus: "MARKS_SUBMITTED",
        submittedById: ctx.userId,
        submittedAt: now,
        lastDecisionReason: transitionReason,
      },
      select: {
        id: true,
        code: true,
        branchId: true,
        resultStatus: true,
        submittedAt: true,
      },
    });

    const transition = await tx.examStatusTransitionHistory.create({
      data: {
        examinationId: lockedExam.id,
        previousStatus: lockedExam.result_status,
        newStatus: "MARKS_SUBMITTED",
        reason: transitionReason,
        actedById: ctx.userId,
        actedAt: now,
      },
      select: { id: true },
    });

    return {
      examinationId: updated.id,
      examinationCode: updated.code,
      branchId: updated.branchId,
      previousStatus: lockedExam.result_status,
      resultStatus: updated.resultStatus as ExamResultStatusValue,
      submittedAt: now.toISOString(),
      transitionId: transition.id,
      subjectCount: subjectReadinessList.length,
      registeredStudentCount: activeRegistrations.length,
    };
  });

  await recordAuditLog({
    ctx,
    branchId: txResult.branchId,
    action: "EXAM_MARKS_RESUBMITTED",
    entityType: "Examination",
    entityId: txResult.examinationId,
    metadata: {
      examinationId: txResult.examinationId,
      examinationCode: txResult.examinationCode,
      previousStatus: txResult.previousStatus,
      newStatus: txResult.resultStatus,
      transitionId: txResult.transitionId,
      subjectCount: txResult.subjectCount,
      registeredStudentCount: txResult.registeredStudentCount,
      submittedAt: txResult.submittedAt,
      reason: data.reason ?? null,
    },
  });

  return txResult;
}

export async function getExamMarkCorrectionHistory(
  ctx: AuthContext,
  examinationId: string,
  examSubjectId?: string,
  examMarkId?: string
) {
  const caps = resolveExamMarksActorCapabilities(ctx);
  if (caps.isPortalOnlyView || !caps.canViewMarks) {
    throw new AuthorizationError(
      "Forbidden: missing non-portal examination marks viewing permission.",
      403
    );
  }

  if (!isValidUuid(examinationId)) {
    return { status: "NOT_FOUND" as const };
  }
  if (examSubjectId && !isValidUuid(examSubjectId)) {
    throw new DomainError("Invalid examination subject identifier.");
  }
  if (examMarkId && !isValidUuid(examMarkId)) {
    throw new DomainError("Invalid mark identifier.");
  }

  const examination = await prisma.examination.findUnique({
    where: { id: examinationId },
    select: {
      id: true,
      instituteId: true,
      branchId: true,
      code: true,
      name: true,
    },
  });

  if (!examination || examination.instituteId !== ctx.instituteId) {
    return { status: "NOT_FOUND" as const };
  }

  if (!canAccessBranch(ctx, examination.branchId)) {
    return { status: "FORBIDDEN" as const };
  }

  if (examSubjectId) {
    const subj = await prisma.examSubject.findUnique({
      where: { id: examSubjectId },
      select: { id: true, examinationId: true, instituteId: true },
    });
    if (
      !subj ||
      subj.instituteId !== ctx.instituteId ||
      subj.examinationId !== examination.id
    ) {
      return { status: "NOT_FOUND" as const };
    }
  }

  if (examMarkId) {
    const mark = await prisma.examMark.findUnique({
      where: { id: examMarkId },
      select: {
        id: true,
        examinationId: true,
        examSubjectId: true,
        instituteId: true,
      },
    });
    if (
      !mark ||
      mark.instituteId !== ctx.instituteId ||
      mark.examinationId !== examination.id ||
      (examSubjectId && mark.examSubjectId !== examSubjectId)
    ) {
      return { status: "NOT_FOUND" as const };
    }
  }

  const rows = await prisma.examMarkCorrectionHistory.findMany({
    where: {
      examinationId: examination.id,
      ...(examSubjectId ? { examSubjectId } : {}),
      ...(examMarkId ? { examMarkId } : {}),
      examination: {
        instituteId: ctx.instituteId,
        branchId: examination.branchId,
      },
    },
    orderBy: [{ correctedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      examMarkId: true,
      examinationId: true,
      examSubjectId: true,
      studentId: true,
      previousMarks: true,
      newMarks: true,
      previousStatus: true,
      newStatus: true,
      reason: true,
      correctedAt: true,
      examSubject: {
        select: { subjectCode: true, subjectName: true },
      },
      student: {
        select: {
          admissionNumber: true,
          rollNumber: true,
          user: { select: { fullName: true } },
        },
      },
      correctedBy: {
        select: { id: true, fullName: true, email: true },
      },
    },
  });

  const history: ExamMarkCorrectionHistoryDto[] = rows.map((row) => ({
    id: row.id,
    examMarkId: row.examMarkId,
    examinationId: row.examinationId,
    examSubjectId: row.examSubjectId,
    subjectCode: row.examSubject.subjectCode,
    subjectName: row.examSubject.subjectName,
    studentId: row.studentId,
    admissionNumber: row.student.admissionNumber,
    rollNumber: row.student.rollNumber,
    studentName: row.student.user.fullName,
    previousMarks:
      row.previousMarks !== null ? Number(row.previousMarks) : null,
    newMarks: row.newMarks !== null ? Number(row.newMarks) : null,
    previousStatus: row.previousStatus as ExamMarkStatusValue,
    newStatus: row.newStatus as ExamMarkStatusValue,
    reason: row.reason,
    correctedBy: row.correctedBy,
    correctedAt: row.correctedAt.toISOString(),
  }));

  return {
    status: "OK" as const,
    examination: {
      id: examination.id,
      code: examination.code,
      name: examination.name,
    },
    history,
  };
}
