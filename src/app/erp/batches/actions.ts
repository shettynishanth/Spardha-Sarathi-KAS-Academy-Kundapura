"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { canAccessBranch, hasNonPortalPermission } from "@/lib/auth/scope";
import { recordAuditLog } from "@/lib/audit/logger";
import { DomainError, formatActionError } from "@/lib/db/status";
import {
  evaluateBatchActivationSafety,
  evaluateBatchArchiveSafety,
  evaluateBatchCapacitySafety,
} from "@/lib/services/academic-scope";
import { isValidUuid } from "@/lib/validations/ids";
import {
  batchCreateSchema,
  batchUpdateSchema,
} from "@/lib/validations/stage4a";
import type { Stage4AActionState } from "@/app/erp/courses/actions";

function assertNonPortalBatchManager(
  ctx: Parameters<typeof hasNonPortalPermission>[0]
) {
  if (!hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_MANAGE)) {
    throw new AuthorizationError(
      "Forbidden: missing non-portal batch management permission.",
      403
    );
  }
}

export async function createBatchAction(
  _prevState: Stage4AActionState,
  formData: FormData
): Promise<Stage4AActionState> {
  try {
    const rawBranchId = String(formData.get("branchId") ?? "").trim();
    const ctx = await requireApiPermission(PERMISSIONS.BATCHES_MANAGE, {
      branchId: isValidUuid(rawBranchId) ? rawBranchId : null,
    });
    assertNonPortalBatchManager(ctx);

    const rawIsActive = formData.get("isActive");
    const parsed = batchCreateSchema.safeParse({
      code: String(formData.get("code") ?? ""),
      name: String(formData.get("name") ?? ""),
      branchId: rawBranchId,
      courseId: String(formData.get("courseId") ?? ""),
      academicYearId: String(formData.get("academicYearId") ?? ""),
      shift: String(formData.get("shift") ?? "MORNING"),
      maxCapacity: formData.get("maxCapacity") ?? 60,
      isActive:
        rawIsActive === null
          ? true
          : rawIsActive === "true" || rawIsActive === "on",
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted batch fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;

    if (!canAccessBranch(ctx, input.branchId)) {
      return {
        ok: false,
        message: "Forbidden: cannot create batch outside your authorized branch.",
      };
    }

    const batch = await prisma.$transaction(async (tx) => {
      const [duplicate, branch, course, academicYear] = await Promise.all([
        tx.batch.findFirst({
          where: { instituteId: ctx.instituteId, code: input.code },
          select: { id: true },
        }),
        tx.branch.findFirst({
          where: { id: input.branchId, instituteId: ctx.instituteId },
          select: { id: true, isActive: true },
        }),
        tx.course.findFirst({
          where: { id: input.courseId, instituteId: ctx.instituteId },
          select: { id: true, isActive: true },
        }),
        tx.academicYear.findFirst({
          where: { id: input.academicYearId, instituteId: ctx.instituteId },
          select: { id: true, isActive: true, startDate: true, endDate: true },
        }),
      ]);

      if (duplicate) {
        throw new DomainError(
          `A batch with code '${input.code}' already exists in this institute.`
        );
      }

      if (!branch || !course || !academicYear) {
        throw new DomainError(
          "Selected branch, course, or academic year was not found in your institute."
        );
      }

      const activationCheck = evaluateBatchActivationSafety({
        branchIsActive: branch.isActive,
        courseIsActive: course.isActive,
        academicYearIsActive: academicYear.isActive,
        academicYearStartDate: academicYear.startDate,
        academicYearEndDate: academicYear.endDate,
      });

      if (!activationCheck.allowed) {
        throw new DomainError(
          activationCheck.reason ?? "Invalid batch relationship state."
        );
      }

      return tx.batch.create({
        data: {
          instituteId: ctx.instituteId,
          branchId: input.branchId,
          courseId: input.courseId,
          academicYearId: input.academicYearId,
          code: input.code,
          name: input.name,
          shift: input.shift,
          maxCapacity: input.maxCapacity,
          isActive: input.isActive,
        },
      });
    });

    await recordAuditLog({
      ctx,
      branchId: batch.branchId,
      action: "BATCH_CREATED",
      entityType: "Batch",
      entityId: batch.id,
      metadata: {
        code: batch.code,
        courseId: batch.courseId,
        academicYearId: batch.academicYearId,
        maxCapacity: batch.maxCapacity,
      },
    });

    revalidatePath("/erp/batches");
    revalidatePath(`/erp/courses/${batch.courseId}`);
    revalidatePath("/erp/courses");
    revalidatePath("/erp/students/new");
    revalidatePath("/erp/dashboard");

    return {
      ok: true,
      createdId: batch.id,
      message: `Batch '${batch.code}' created.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to create batch."),
    };
  }
}

export async function updateBatchAction(
  _prevState: Stage4AActionState,
  formData: FormData
): Promise<Stage4AActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.BATCHES_MANAGE);
    assertNonPortalBatchManager(ctx);

    const parsed = batchUpdateSchema.safeParse({
      batchId: String(formData.get("batchId") ?? ""),
      code: String(formData.get("code") ?? ""),
      name: String(formData.get("name") ?? ""),
      branchId: String(formData.get("branchId") ?? ""),
      courseId: String(formData.get("courseId") ?? ""),
      academicYearId: String(formData.get("academicYearId") ?? ""),
      shift: String(formData.get("shift") ?? "MORNING"),
      maxCapacity: formData.get("maxCapacity") ?? 60,
      isActive: formData.get("isActive") === "true" || formData.get("isActive") === "on",
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted batch fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;

    await prisma.$transaction(async (tx) => {
      const existing = await tx.batch.findUnique({
        where: { id: input.batchId },
        select: {
          id: true,
          instituteId: true,
          branchId: true,
          courseId: true,
          code: true,
          isActive: true,
        },
      });

      if (!existing || existing.instituteId !== ctx.instituteId) {
        throw new DomainError("Batch record not found.");
      }

      if (
        !canAccessBranch(ctx, existing.branchId) ||
        !canAccessBranch(ctx, input.branchId)
      ) {
        throw new AuthorizationError(
          "Forbidden: cross-branch batch modification denied.",
          403
        );
      }

      const [duplicate, branch, course, academicYear, activeStudentCount] =
        await Promise.all([
          existing.code !== input.code
            ? tx.batch.findFirst({
                where: {
                  instituteId: ctx.instituteId,
                  code: input.code,
                  id: { not: existing.id },
                },
                select: { id: true },
              })
            : Promise.resolve(null),
          tx.branch.findFirst({
            where: { id: input.branchId, instituteId: ctx.instituteId },
            select: { id: true, isActive: true },
          }),
          tx.course.findFirst({
            where: { id: input.courseId, instituteId: ctx.instituteId },
            select: { id: true, isActive: true },
          }),
          tx.academicYear.findFirst({
            where: { id: input.academicYearId, instituteId: ctx.instituteId },
            select: { id: true, isActive: true, startDate: true, endDate: true },
          }),
          tx.student.count({
            where: {
              instituteId: ctx.instituteId,
              batchId: existing.id,
              deletedAt: null,
              academicStatus: "ACTIVE",
            },
          }),
        ]);

      if (duplicate) {
        throw new DomainError(
          `Another batch already uses code '${input.code}'.`
        );
      }

      if (!branch || !course || !academicYear) {
        throw new DomainError(
          "Selected branch, course, or academic year was not found in your institute."
        );
      }

      if (existing.branchId !== input.branchId && activeStudentCount > 0) {
        throw new DomainError(
          `Cannot change branch while ${activeStudentCount} active student(s) remain enrolled in this batch.`
        );
      }

      const capacityCheck = evaluateBatchCapacitySafety({
        maxCapacity: input.maxCapacity,
        currentActiveStudentCount: activeStudentCount,
      });
      if (!capacityCheck.allowed) {
        throw new DomainError(
          capacityCheck.reason ?? "Invalid batch capacity."
        );
      }

      if (input.isActive) {
        const activationCheck = evaluateBatchActivationSafety({
          branchIsActive: branch.isActive,
          courseIsActive: course.isActive,
          academicYearIsActive: academicYear.isActive,
          academicYearStartDate: academicYear.startDate,
          academicYearEndDate: academicYear.endDate,
        });
        if (!activationCheck.allowed) {
          throw new DomainError(
            activationCheck.reason ?? "Invalid batch relationship state."
          );
        }
      } else if (existing.isActive) {
        const archiveCheck = evaluateBatchArchiveSafety({
          targetActive: false,
          activeStudentCount,
        });
        if (!archiveCheck.allowed) {
          throw new DomainError(
            archiveCheck.reason ?? "Batch cannot be archived."
          );
        }
      }

      await tx.batch.update({
        where: { id: existing.id },
        data: {
          code: input.code,
          name: input.name,
          branchId: input.branchId,
          courseId: input.courseId,
          academicYearId: input.academicYearId,
          shift: input.shift,
          maxCapacity: input.maxCapacity,
          isActive: input.isActive,
        },
      });
    });

    await recordAuditLog({
      ctx,
      branchId: input.branchId,
      action: "BATCH_UPDATED",
      entityType: "Batch",
      entityId: input.batchId,
      metadata: {
        code: input.code,
        courseId: input.courseId,
        maxCapacity: input.maxCapacity,
        isActive: input.isActive,
      },
    });

    revalidatePath(`/erp/batches/${input.batchId}`);
    revalidatePath("/erp/batches");
    revalidatePath(`/erp/courses/${input.courseId}`);
    revalidatePath("/erp/courses");
    revalidatePath("/erp/students/new");

    return { ok: true, message: "Batch configuration updated." };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to update batch."),
    };
  }
}

export async function toggleBatchArchiveAction(
  batchId: string,
  targetActive: boolean
): Promise<Stage4AActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.BATCHES_MANAGE);
    assertNonPortalBatchManager(ctx);

    if (!isValidUuid(batchId)) {
      return { ok: false, message: "Invalid batch identifier." };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.batch.findUnique({
        where: { id: batchId },
        select: {
          id: true,
          instituteId: true,
          branchId: true,
          courseId: true,
          code: true,
          isActive: true,
          branch: { select: { isActive: true } },
          course: { select: { isActive: true } },
          academicYear: {
            select: { isActive: true, startDate: true, endDate: true },
          },
        },
      });

      if (!existing || existing.instituteId !== ctx.instituteId) {
        throw new DomainError("Batch record not found.");
      }

      if (!canAccessBranch(ctx, existing.branchId)) {
        throw new AuthorizationError(
          "Forbidden: cross-branch batch status change denied.",
          403
        );
      }

      if (existing.isActive === targetActive) {
        throw new DomainError(
          targetActive
            ? "Batch is already active."
            : "Batch is already archived."
        );
      }

      if (!targetActive) {
        const activeStudentCount = await tx.student.count({
          where: {
            instituteId: ctx.instituteId,
            batchId: existing.id,
            deletedAt: null,
            academicStatus: "ACTIVE",
          },
        });
        const archiveCheck = evaluateBatchArchiveSafety({
          targetActive: false,
          activeStudentCount,
        });
        if (!archiveCheck.allowed) {
          throw new DomainError(
            archiveCheck.reason ?? "Batch cannot be archived."
          );
        }
      } else {
        const activationCheck = evaluateBatchActivationSafety({
          branchIsActive: existing.branch.isActive,
          courseIsActive: existing.course.isActive,
          academicYearIsActive: existing.academicYear.isActive,
          academicYearStartDate: existing.academicYear.startDate,
          academicYearEndDate: existing.academicYear.endDate,
        });
        if (!activationCheck.allowed) {
          throw new DomainError(
            activationCheck.reason ?? "Cannot reactivate batch."
          );
        }
      }

      return tx.batch.update({
        where: { id: existing.id },
        data: { isActive: targetActive },
        select: { id: true, code: true, branchId: true, courseId: true },
      });
    });

    await recordAuditLog({
      ctx,
      branchId: updated.branchId,
      action: targetActive ? "BATCH_REACTIVATED" : "BATCH_ARCHIVED",
      entityType: "Batch",
      entityId: updated.id,
      metadata: { code: updated.code },
    });

    revalidatePath(`/erp/batches/${updated.id}`);
    revalidatePath("/erp/batches");
    revalidatePath(`/erp/courses/${updated.courseId}`);
    revalidatePath("/erp/courses");
    revalidatePath("/erp/students/new");

    return {
      ok: true,
      message: targetActive
        ? `Batch '${updated.code}' reactivated.`
        : `Batch '${updated.code}' archived.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to update batch status."),
    };
  }
}
