"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { canAccessBranch, hasNonPortalPermission } from "@/lib/auth/scope";
import { recordAuditLog } from "@/lib/audit/logger";
import { DomainError, formatActionError } from "@/lib/db/status";
import { validateBatchDateRange } from "@/lib/services/academic-scope";
import { lockBatchesInTx } from "@/lib/services/enrollments";
import {
  evaluateBatchCapacityForEnrollment,
  evaluateBatchTransferEligibility,
  evaluateEnrollmentEffectiveDate,
  evaluateStudentEnrollmentEligibility,
  evaluateWithdrawalEligibility,
} from "@/lib/services/enrollment-scope";
import {
  enrollStudentSchema,
  transferBatchSchema,
  withdrawEnrollmentSchema,
} from "@/lib/validations/stage4b";

export interface Stage4BActionState {
  ok: boolean;
  message?: string;
  createdId?: string;
  fieldErrors?: Record<string, string[]>;
}

function assertEnrollmentAuthority(
  ctx: Parameters<typeof hasNonPortalPermission>[0]
) {
  if (
    !hasNonPortalPermission(ctx, PERMISSIONS.STUDENTS_MANAGE) ||
    !hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_VIEW)
  ) {
    throw new AuthorizationError(
      "Forbidden: insufficient enrollment management permissions.",
      403
    );
  }
}

export async function enrollStudentInBatchAction(
  _prevState: Stage4BActionState,
  formData: FormData
): Promise<Stage4BActionState> {
  try {
    const rawBranchId = String(formData.get("branchId") ?? "").trim();
    const ctx = await requireApiPermission(PERMISSIONS.STUDENTS_MANAGE, {
      branchId: rawBranchId || null,
    });
    assertEnrollmentAuthority(ctx);

    const parsed = enrollStudentSchema.safeParse({
      studentId: String(formData.get("studentId") ?? ""),
      branchId: rawBranchId,
      academicYearId: String(formData.get("academicYearId") ?? ""),
      courseId: String(formData.get("courseId") ?? ""),
      batchId: String(formData.get("batchId") ?? ""),
      effectiveFrom: String(formData.get("effectiveFrom") ?? ""),
      status: String(formData.get("status") ?? "ACTIVE"),
      notes: String(formData.get("notes") ?? ""),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted enrollment fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      const student = await tx.student.findUnique({
        where: { id: input.studentId },
        select: {
          id: true,
          userId: true,
          instituteId: true,
          branchId: true,
          batchId: true,
          academicStatus: true,
          admissionNumber: true,
          deletedAt: true,
        },
      });

      if (!student || student.deletedAt || student.instituteId !== ctx.instituteId) {
        throw new DomainError("Selected student record was not found.");
      }

      if (
        !canAccessBranch(ctx, student.branchId) ||
        !canAccessBranch(ctx, input.branchId)
      ) {
        throw new AuthorizationError(
          "Forbidden: cross-branch student enrollment denied.",
          403
        );
      }

      const lockedBatches = await lockBatchesInTx(tx, ctx.instituteId, [input.batchId]);
      const lockedBatch = lockedBatches.get(input.batchId);
      if (!lockedBatch) {
        throw new DomainError("Selected batch was not found in your institute.");
      }
      if (!lockedBatch.is_active) {
        throw new DomainError("Selected batch is archived or inactive.");
      }
      if (
        lockedBatch.branch_id !== input.branchId ||
        lockedBatch.course_id !== input.courseId ||
        lockedBatch.academic_year_id !== input.academicYearId
      ) {
        throw new DomainError(
          "Selected batch does not match the chosen branch, course, and academic year."
        );
      }

      const [branch, course, academicYear, existingTargetEnrollment, activeBatchCount] =
        await Promise.all([
          tx.branch.findFirst({
            where: { id: input.branchId, instituteId: ctx.instituteId, isActive: true },
            select: { id: true },
          }),
          tx.course.findFirst({
            where: { id: input.courseId, instituteId: ctx.instituteId, isActive: true },
            select: { id: true },
          }),
          tx.academicYear.findFirst({
            where: {
              id: input.academicYearId,
              instituteId: ctx.instituteId,
              isActive: true,
            },
            select: { id: true, startDate: true, endDate: true },
          }),
          tx.studentEnrollmentHistory.findFirst({
            where: {
              studentId: student.id,
              batchId: input.batchId,
              isCurrent: true,
              status: "ACTIVE",
            },
            select: { id: true },
          }),
          tx.student.count({
            where: {
              instituteId: ctx.instituteId,
              batchId: lockedBatch.id,
              deletedAt: null,
              academicStatus: "ACTIVE",
            },
          }),
        ]);

      if (!branch) {
        throw new DomainError("Selected branch is invalid or inactive.");
      }
      if (!course) {
        throw new DomainError("Selected course is invalid or archived.");
      }
      if (!academicYear) {
        throw new DomainError("Selected academic year is invalid or inactive.");
      }

      const yearDateCheck = validateBatchDateRange(
        academicYear.startDate,
        academicYear.endDate
      );
      if (!yearDateCheck.valid) {
        throw new DomainError(yearDateCheck.reason ?? "Invalid academic session dates.");
      }

      const dateCheck = evaluateEnrollmentEffectiveDate({
        effectiveDateStr: input.effectiveFrom,
        minAllowedDateStr: "2000-01-01",
        maxAllowedDateStr: academicYear.endDate.toISOString().slice(0, 10),
      });
      if (!dateCheck.valid) {
        throw new DomainError(dateCheck.reason ?? "Invalid enrollment date.");
      }

      const eligibility = evaluateStudentEnrollmentEligibility({
        studentDeletedAt: student.deletedAt,
        studentAcademicStatus: student.academicStatus,
        currentBatchId: student.batchId,
        targetBatchId: lockedBatch.id,
        hasActiveCurrentRecordInTarget: Boolean(existingTargetEnrollment),
      });
      if (!eligibility.eligible) {
        throw new DomainError(eligibility.reason ?? "Student is ineligible for enrollment.");
      }

      const capacity = evaluateBatchCapacityForEnrollment({
        activeEnrolledCount: activeBatchCount,
        maxCapacity: lockedBatch.max_capacity,
      });
      if (!capacity.available) {
        throw new DomainError(capacity.reason ?? "Batch is at full capacity.");
      }

      const effectiveDate = new Date(`${input.effectiveFrom}T00:00:00.000Z`);

      // Close any prior non-batch current enrollment history rows while preserving history
      await tx.studentEnrollmentHistory.updateMany({
        where: { studentId: student.id, isCurrent: true },
        data: {
          isCurrent: false,
          effectiveTo: effectiveDate,
          status: "COMPLETED",
        },
      });

      const enrollment = await tx.studentEnrollmentHistory.create({
        data: {
          studentId: student.id,
          branchId: input.branchId,
          academicYearId: input.academicYearId,
          courseId: input.courseId,
          batchId: lockedBatch.id,
          effectiveFrom: effectiveDate,
          isCurrent: true,
          status: input.status,
          notes: input.notes || "Enrolled via Batch Allocation workflow",
        },
      });

      await tx.student.update({
        where: { id: student.id },
        data: {
          branchId: input.branchId,
          academicYearId: input.academicYearId,
          courseId: input.courseId,
          batchId: lockedBatch.id,
        },
      });

      if (student.branchId !== input.branchId) {
        await tx.user.update({
          where: { id: student.userId },
          data: { defaultBranchId: input.branchId },
        });
      }

      return { enrollment, student, lockedBatch };
    });

    await recordAuditLog({
      ctx,
      branchId: input.branchId,
      action: "STUDENT_ENROLLED",
      entityType: "Student",
      entityId: result.student.id,
      metadata: {
        enrollmentId: result.enrollment.id,
        admissionNumber: result.student.admissionNumber,
        batchId: result.lockedBatch.id,
        batchCode: result.lockedBatch.code,
        courseId: input.courseId,
        academicYearId: input.academicYearId,
        effectiveFrom: input.effectiveFrom,
      },
    });

    revalidatePath("/erp/enrollments");
    revalidatePath("/erp/enrollments/new");
    revalidatePath(`/erp/enrollments/${result.enrollment.id}`);
    revalidatePath(`/erp/students/${result.student.id}`);
    revalidatePath("/erp/students");
    revalidatePath("/erp/batches");
    revalidatePath(`/erp/batches/${result.lockedBatch.id}`);
    revalidatePath(`/erp/courses/${input.courseId}`);
    revalidatePath("/erp/dashboard");

    return {
      ok: true,
      createdId: result.enrollment.id,
      message: `Enrolled ${result.student.admissionNumber} into batch '${result.lockedBatch.code}'.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to enroll student."),
    };
  }
}

export async function transferStudentBatchAction(
  _prevState: Stage4BActionState,
  formData: FormData
): Promise<Stage4BActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.STUDENTS_MANAGE);
    assertEnrollmentAuthority(ctx);

    const parsed = transferBatchSchema.safeParse({
      studentId: String(formData.get("studentId") ?? ""),
      destinationBatchId: String(formData.get("destinationBatchId") ?? ""),
      effectiveDate: String(formData.get("effectiveDate") ?? ""),
      reason: String(formData.get("reason") ?? ""),
      notes: String(formData.get("notes") ?? ""),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted batch transfer fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      const student = await tx.student.findUnique({
        where: { id: input.studentId },
        select: {
          id: true,
          userId: true,
          instituteId: true,
          branchId: true,
          batchId: true,
          academicStatus: true,
          admissionNumber: true,
          deletedAt: true,
        },
      });

      if (!student || student.deletedAt || student.instituteId !== ctx.instituteId) {
        throw new DomainError("Student record was not found.");
      }

      if (!canAccessBranch(ctx, student.branchId)) {
        throw new AuthorizationError(
          "Forbidden: cross-branch student transfer denied.",
          403
        );
      }

      const currentEnrollment = await tx.studentEnrollmentHistory.findFirst({
        where: { studentId: student.id, isCurrent: true },
        orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          branchId: true,
          courseId: true,
          academicYearId: true,
          batchId: true,
          effectiveFrom: true,
          notes: true,
        },
      });

      const transferEligibility = evaluateBatchTransferEligibility({
        studentDeletedAt: student.deletedAt,
        studentAcademicStatus: student.academicStatus,
        currentBatchId: student.batchId,
        destinationBatchId: input.destinationBatchId,
        currentEffectiveFromStr: currentEnrollment
          ? currentEnrollment.effectiveFrom.toISOString().slice(0, 10)
          : null,
        transferDateStr: input.effectiveDate,
      });

      if (!transferEligibility.allowed) {
        throw new DomainError(
          transferEligibility.reason ?? "Batch transfer is not permitted."
        );
      }

      const sourceBatchId = student.batchId!;
      const lockedBatches = await lockBatchesInTx(tx, ctx.instituteId, [
        sourceBatchId,
        input.destinationBatchId,
      ]);

      const destBatch = lockedBatches.get(input.destinationBatchId);
      if (!destBatch) {
        throw new DomainError("Destination batch was not found in your institute.");
      }
      if (!destBatch.is_active) {
        throw new DomainError("Destination batch is archived or inactive.");
      }
      if (!canAccessBranch(ctx, destBatch.branch_id)) {
        throw new AuthorizationError(
          "Forbidden: cannot transfer student to a batch outside your authorized branch.",
          403
        );
      }

      const [destBranch, destCourse, destYear, destActiveCount] = await Promise.all([
        tx.branch.findFirst({
          where: { id: destBatch.branch_id, instituteId: ctx.instituteId, isActive: true },
          select: { id: true },
        }),
        tx.course.findFirst({
          where: { id: destBatch.course_id, instituteId: ctx.instituteId, isActive: true },
          select: { id: true },
        }),
        tx.academicYear.findFirst({
          where: {
            id: destBatch.academic_year_id,
            instituteId: ctx.instituteId,
            isActive: true,
          },
          select: { id: true, startDate: true, endDate: true },
        }),
        tx.student.count({
          where: {
            instituteId: ctx.instituteId,
            batchId: destBatch.id,
            deletedAt: null,
            academicStatus: "ACTIVE",
          },
        }),
      ]);

      if (!destBranch || !destCourse || !destYear) {
        throw new DomainError(
          "Destination batch branch, course, or academic year is inactive."
        );
      }

      const dateCheck = evaluateEnrollmentEffectiveDate({
        effectiveDateStr: input.effectiveDate,
        maxAllowedDateStr: destYear.endDate.toISOString().slice(0, 10),
      });
      if (!dateCheck.valid) {
        throw new DomainError(dateCheck.reason ?? "Invalid transfer date.");
      }

      const capacityCheck = evaluateBatchCapacityForEnrollment({
        activeEnrolledCount: destActiveCount,
        maxCapacity: destBatch.max_capacity,
      });
      if (!capacityCheck.available) {
        throw new DomainError(
          capacityCheck.reason ?? "Destination batch is at full capacity."
        );
      }

      const effectiveDateObj = new Date(`${input.effectiveDate}T00:00:00.000Z`);

      if (currentEnrollment) {
        await tx.studentEnrollmentHistory.update({
          where: { id: currentEnrollment.id },
          data: {
            isCurrent: false,
            effectiveTo: effectiveDateObj,
            status: "TRANSFERRED",
            notes: currentEnrollment.notes
              ? `${currentEnrollment.notes} | Transferred: ${input.reason}`
              : `Transferred: ${input.reason}`,
          },
        });
      }

      const newEnrollment = await tx.studentEnrollmentHistory.create({
        data: {
          studentId: student.id,
          branchId: destBatch.branch_id,
          academicYearId: destBatch.academic_year_id,
          courseId: destBatch.course_id,
          batchId: destBatch.id,
          effectiveFrom: effectiveDateObj,
          isCurrent: true,
          status: "ACTIVE",
          notes: input.notes
            ? `Batch transfer (${input.reason}): ${input.notes}`
            : `Transferred to ${destBatch.code}: ${input.reason}`,
        },
      });

      await tx.student.update({
        where: { id: student.id },
        data: {
          branchId: destBatch.branch_id,
          academicYearId: destBatch.academic_year_id,
          courseId: destBatch.course_id,
          batchId: destBatch.id,
        },
      });

      if (student.branchId !== destBatch.branch_id) {
        await tx.user.update({
          where: { id: student.userId },
          data: { defaultBranchId: destBatch.branch_id },
        });
      }

      return {
        student,
        sourceBatchId,
        destBatch,
        newEnrollment,
      };
    });

    await recordAuditLog({
      ctx,
      branchId: result.destBatch.branch_id,
      action: "STUDENT_BATCH_TRANSFERRED",
      entityType: "Student",
      entityId: result.student.id,
      metadata: {
        enrollmentId: result.newEnrollment.id,
        admissionNumber: result.student.admissionNumber,
        fromBatchId: result.sourceBatchId,
        toBatchId: result.destBatch.id,
        toBatchCode: result.destBatch.code,
        fromBranchId: result.student.branchId,
        toBranchId: result.destBatch.branch_id,
        effectiveDate: input.effectiveDate,
        reason: input.reason,
      },
    });

    revalidatePath("/erp/enrollments");
    revalidatePath(`/erp/enrollments/${result.newEnrollment.id}`);
    revalidatePath(`/erp/students/${result.student.id}`);
    revalidatePath("/erp/students");
    revalidatePath("/erp/batches");
    revalidatePath(`/erp/batches/${result.sourceBatchId}`);
    revalidatePath(`/erp/batches/${result.destBatch.id}`);
    revalidatePath(`/erp/courses/${result.destBatch.course_id}`);
    revalidatePath("/erp/dashboard");

    return {
      ok: true,
      createdId: result.newEnrollment.id,
      message: `Transferred ${result.student.admissionNumber} to batch '${result.destBatch.code}'.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to transfer batch."),
    };
  }
}

export async function withdrawStudentFromBatchAction(
  _prevState: Stage4BActionState,
  formData: FormData
): Promise<Stage4BActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.STUDENTS_MANAGE);
    assertEnrollmentAuthority(ctx);

    const parsed = withdrawEnrollmentSchema.safeParse({
      studentId: String(formData.get("studentId") ?? ""),
      effectiveDate: String(formData.get("effectiveDate") ?? ""),
      reason: String(formData.get("reason") ?? ""),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted withdrawal fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      const student = await tx.student.findUnique({
        where: { id: input.studentId },
        select: {
          id: true,
          instituteId: true,
          branchId: true,
          courseId: true,
          academicYearId: true,
          batchId: true,
          admissionDate: true,
          admissionNumber: true,
          deletedAt: true,
        },
      });

      if (!student || student.deletedAt || student.instituteId !== ctx.instituteId) {
        throw new DomainError("Student record was not found.");
      }

      if (!canAccessBranch(ctx, student.branchId)) {
        throw new AuthorizationError(
          "Forbidden: cross-branch enrollment withdrawal denied.",
          403
        );
      }

      const currentEnrollment = await tx.studentEnrollmentHistory.findFirst({
        where: { studentId: student.id, isCurrent: true },
        orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          batchId: true,
          status: true,
          effectiveFrom: true,
          notes: true,
        },
      });

      const activeBatchId = student.batchId ?? currentEnrollment?.batchId ?? null;

      const withdrawalCheck = evaluateWithdrawalEligibility({
        studentDeletedAt: student.deletedAt,
        currentBatchId: activeBatchId,
        hasActiveEnrollmentRow: Boolean(currentEnrollment?.batchId),
        currentEnrollmentStatus: currentEnrollment?.status,
        currentEffectiveFromStr: currentEnrollment
          ? currentEnrollment.effectiveFrom.toISOString().slice(0, 10)
          : null,
        withdrawalDateStr: input.effectiveDate,
      });

      if (!withdrawalCheck.allowed) {
        throw new DomainError(
          withdrawalCheck.reason ?? "Withdrawal is not permitted."
        );
      }

      if (activeBatchId) {
        await lockBatchesInTx(tx, ctx.instituteId, [activeBatchId]);
      }

      const effectiveDateObj = new Date(`${input.effectiveDate}T00:00:00.000Z`);

      let closedEnrollmentId: string;
      if (currentEnrollment) {
        await tx.studentEnrollmentHistory.update({
          where: { id: currentEnrollment.id },
          data: {
            isCurrent: false,
            effectiveTo: effectiveDateObj,
            status: "WITHDRAWN",
            notes: currentEnrollment.notes
              ? `${currentEnrollment.notes} | Withdrawn: ${input.reason}`
              : `Withdrawn: ${input.reason}`,
          },
        });
        closedEnrollmentId = currentEnrollment.id;
      } else {
        const preserved = await tx.studentEnrollmentHistory.create({
          data: {
            studentId: student.id,
            branchId: student.branchId,
            academicYearId: student.academicYearId,
            courseId: student.courseId,
            batchId: activeBatchId,
            effectiveFrom: student.admissionDate,
            effectiveTo: effectiveDateObj,
            isCurrent: false,
            status: "WITHDRAWN",
            notes: `Withdrawn: ${input.reason}`,
          },
        });
        closedEnrollmentId = preserved.id;
      }

      await tx.student.update({
        where: { id: student.id },
        data: { batchId: null },
      });

      return {
        student,
        activeBatchId,
        closedEnrollmentId,
      };
    });

    await recordAuditLog({
      ctx,
      branchId: result.student.branchId,
      action: "STUDENT_BATCH_WITHDRAWN",
      entityType: "Student",
      entityId: result.student.id,
      metadata: {
        enrollmentId: result.closedEnrollmentId,
        admissionNumber: result.student.admissionNumber,
        batchId: result.activeBatchId,
        effectiveDate: input.effectiveDate,
        reason: input.reason,
      },
    });

    revalidatePath("/erp/enrollments");
    revalidatePath(`/erp/enrollments/${result.closedEnrollmentId}`);
    revalidatePath(`/erp/students/${result.student.id}`);
    revalidatePath("/erp/students");
    revalidatePath("/erp/batches");
    if (result.activeBatchId) {
      revalidatePath(`/erp/batches/${result.activeBatchId}`);
    }
    if (result.student.courseId) {
      revalidatePath(`/erp/courses/${result.student.courseId}`);
    }
    revalidatePath("/erp/dashboard");

    return {
      ok: true,
      message: `Withdrew ${result.student.admissionNumber} from batch allocation. Batch seat released.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to withdraw student from batch."),
    };
  }
}
