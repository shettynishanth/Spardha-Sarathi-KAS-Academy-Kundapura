"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { hasNonPortalPermission } from "@/lib/auth/scope";
import { recordAuditLog } from "@/lib/audit/logger";
import { DomainError, formatActionError } from "@/lib/db/status";
import { evaluateCourseArchiveSafety } from "@/lib/services/academic-scope";
import { isValidUuid } from "@/lib/validations/ids";
import {
  courseCreateSchema,
  courseUpdateSchema,
} from "@/lib/validations/stage4a";

export interface Stage4AActionState {
  ok: boolean;
  message?: string;
  createdId?: string;
  fieldErrors?: Record<string, string[]>;
}

function assertNonPortalCourseManager(
  ctx: Parameters<typeof hasNonPortalPermission>[0]
) {
  if (!hasNonPortalPermission(ctx, PERMISSIONS.COURSES_MANAGE)) {
    throw new AuthorizationError(
      "Forbidden: missing non-portal course management permission.",
      403
    );
  }
}

export async function createCourseAction(
  _prevState: Stage4AActionState,
  formData: FormData
): Promise<Stage4AActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.COURSES_MANAGE);
    assertNonPortalCourseManager(ctx);

    const rawIsActive = formData.get("isActive");
    const parsed = courseCreateSchema.safeParse({
      code: String(formData.get("code") ?? ""),
      title: String(formData.get("title") ?? ""),
      vertical: String(formData.get("vertical") ?? ""),
      durationMonths: formData.get("durationMonths") ?? 12,
      isActive:
        rawIsActive === null
          ? true
          : rawIsActive === "true" || rawIsActive === "on",
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted course fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;

    const course = await prisma.$transaction(async (tx) => {
      const duplicate = await tx.course.findFirst({
        where: { instituteId: ctx.instituteId, code: input.code },
        select: { id: true },
      });
      if (duplicate) {
        throw new DomainError(
          `A course with code '${input.code}' already exists in this institute.`
        );
      }

      return tx.course.create({
        data: {
          instituteId: ctx.instituteId,
          code: input.code,
          title: input.title,
          vertical: input.vertical,
          durationMonths: input.durationMonths,
          isActive: input.isActive,
        },
      });
    });

    await recordAuditLog({
      ctx,
      action: "COURSE_CREATED",
      entityType: "Course",
      entityId: course.id,
      metadata: {
        code: course.code,
        title: course.title,
        vertical: course.vertical,
      },
    });

    revalidatePath("/erp/courses");
    revalidatePath("/erp/batches");
    revalidatePath("/erp/batches/new");
    revalidatePath("/erp/students/new");
    revalidatePath("/erp/dashboard");

    return {
      ok: true,
      createdId: course.id,
      message: `Course '${course.code}' created.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to create course."),
    };
  }
}

export async function updateCourseAction(
  _prevState: Stage4AActionState,
  formData: FormData
): Promise<Stage4AActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.COURSES_MANAGE);
    assertNonPortalCourseManager(ctx);

    const parsed = courseUpdateSchema.safeParse({
      courseId: String(formData.get("courseId") ?? ""),
      code: String(formData.get("code") ?? ""),
      title: String(formData.get("title") ?? ""),
      vertical: String(formData.get("vertical") ?? ""),
      durationMonths: formData.get("durationMonths") ?? 12,
      isActive: formData.get("isActive") === "true" || formData.get("isActive") === "on",
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please check the highlighted course fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;

    await prisma.$transaction(async (tx) => {
      const existing = await tx.course.findUnique({
        where: { id: input.courseId },
        select: { id: true, instituteId: true, code: true, isActive: true },
      });

      if (!existing || existing.instituteId !== ctx.instituteId) {
        throw new DomainError("Course record not found.");
      }

      if (existing.code !== input.code) {
        const duplicate = await tx.course.findFirst({
          where: {
            instituteId: ctx.instituteId,
            code: input.code,
            id: { not: existing.id },
          },
          select: { id: true },
        });
        if (duplicate) {
          throw new DomainError(
            `Another course already uses code '${input.code}'.`
          );
        }
      }

      if (!input.isActive && existing.isActive) {
        const [activeBatchCount, activeStudentCount] = await Promise.all([
          tx.batch.count({
            where: {
              instituteId: ctx.instituteId,
              courseId: existing.id,
              isActive: true,
            },
          }),
          tx.student.count({
            where: {
              instituteId: ctx.instituteId,
              courseId: existing.id,
              deletedAt: null,
              academicStatus: "ACTIVE",
            },
          }),
        ]);
        const archiveCheck = evaluateCourseArchiveSafety({
          targetActive: false,
          activeBatchCount,
          activeStudentCount,
        });
        if (!archiveCheck.allowed) {
          throw new DomainError(
            archiveCheck.reason ?? "Course cannot be archived."
          );
        }
      }

      await tx.course.update({
        where: { id: existing.id },
        data: {
          code: input.code,
          title: input.title,
          vertical: input.vertical,
          durationMonths: input.durationMonths,
          isActive: input.isActive,
        },
      });
    });

    await recordAuditLog({
      ctx,
      action: "COURSE_UPDATED",
      entityType: "Course",
      entityId: input.courseId,
      metadata: {
        code: input.code,
        isActive: input.isActive,
      },
    });

    revalidatePath(`/erp/courses/${input.courseId}`);
    revalidatePath("/erp/courses");
    revalidatePath("/erp/batches");
    revalidatePath("/erp/batches/new");
    revalidatePath("/erp/students/new");

    return { ok: true, message: "Course details updated." };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to update course."),
    };
  }
}

export async function toggleCourseArchiveAction(
  courseId: string,
  targetActive: boolean
): Promise<Stage4AActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.COURSES_MANAGE);
    assertNonPortalCourseManager(ctx);

    if (!isValidUuid(courseId)) {
      return { ok: false, message: "Invalid course identifier." };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.course.findUnique({
        where: { id: courseId },
        select: { id: true, instituteId: true, code: true, isActive: true },
      });

      if (!existing || existing.instituteId !== ctx.instituteId) {
        throw new DomainError("Course record not found.");
      }

      if (existing.isActive === targetActive) {
        throw new DomainError(
          targetActive
            ? "Course is already active."
            : "Course is already archived."
        );
      }

      if (!targetActive) {
        const [activeBatchCount, activeStudentCount] = await Promise.all([
          tx.batch.count({
            where: {
              instituteId: ctx.instituteId,
              courseId: existing.id,
              isActive: true,
            },
          }),
          tx.student.count({
            where: {
              instituteId: ctx.instituteId,
              courseId: existing.id,
              deletedAt: null,
              academicStatus: "ACTIVE",
            },
          }),
        ]);
        const archiveCheck = evaluateCourseArchiveSafety({
          targetActive: false,
          activeBatchCount,
          activeStudentCount,
        });
        if (!archiveCheck.allowed) {
          throw new DomainError(
            archiveCheck.reason ?? "Course cannot be archived."
          );
        }
      }

      return tx.course.update({
        where: { id: existing.id },
        data: { isActive: targetActive },
        select: { id: true, code: true, isActive: true },
      });
    });

    await recordAuditLog({
      ctx,
      action: targetActive ? "COURSE_REACTIVATED" : "COURSE_ARCHIVED",
      entityType: "Course",
      entityId: updated.id,
      metadata: { code: updated.code },
    });

    revalidatePath(`/erp/courses/${updated.id}`);
    revalidatePath("/erp/courses");
    revalidatePath("/erp/batches");
    revalidatePath("/erp/batches/new");
    revalidatePath("/erp/students/new");

    return {
      ok: true,
      message: targetActive
        ? `Course '${updated.code}' reactivated.`
        : `Course '${updated.code}' archived.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to update course status."),
    };
  }
}
