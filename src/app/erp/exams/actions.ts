"use server";

import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requireApiPermission } from "@/lib/auth/session";
import { formatActionError } from "@/lib/db/status";
import { isValidUuid } from "@/lib/validations/ids";
import {
  examinationCreateSchema,
  examinationUpdateSchema,
} from "@/lib/validations/stage4d";
import {
  assertNonPortalExamManager,
  createExaminationRecord,
  toggleExaminationActiveRecord,
  updateExaminationRecord,
} from "@/lib/services/examinations";

export interface Stage4DActionState {
  ok: boolean;
  message?: string;
  createdId?: string;
  fieldErrors?: Record<string, string[]>;
}

export async function createExaminationAction(
  _prevState: Stage4DActionState,
  formData: FormData
): Promise<Stage4DActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_MANAGE);
    assertNonPortalExamManager(ctx);

    const rawIsActive = formData.get("isActive");
    const parsed = examinationCreateSchema.safeParse({
      code: String(formData.get("code") ?? ""),
      name: String(formData.get("name") ?? ""),
      examType: String(formData.get("examType") ?? ""),
      description: String(formData.get("description") ?? ""),
      branchId: String(formData.get("branchId") ?? ""),
      academicYearId: String(formData.get("academicYearId") ?? ""),
      courseId: String(formData.get("courseId") ?? ""),
      batchId: String(formData.get("batchId") ?? ""),
      startDate: String(formData.get("startDate") ?? ""),
      endDate: String(formData.get("endDate") ?? ""),
      registrationDeadline: String(formData.get("registrationDeadline") ?? ""),
      isActive:
        rawIsActive === null
          ? true
          : rawIsActive === "true" || rawIsActive === "on",
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted examination fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const created = await createExaminationRecord(ctx, parsed.data);

    revalidatePath("/erp/exams");
    revalidatePath("/erp/dashboard");

    return {
      ok: true,
      createdId: created.id,
      message: `Examination '${created.code}' created in DRAFT status.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to create examination."),
    };
  }
}

export async function updateExaminationAction(
  _prevState: Stage4DActionState,
  formData: FormData
): Promise<Stage4DActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_MANAGE);
    assertNonPortalExamManager(ctx);

    const rawIsActive = formData.get("isActive");
    const parsed = examinationUpdateSchema.safeParse({
      examinationId: String(formData.get("examinationId") ?? ""),
      code: String(formData.get("code") ?? ""),
      name: String(formData.get("name") ?? ""),
      examType: String(formData.get("examType") ?? ""),
      description: String(formData.get("description") ?? ""),
      branchId: String(formData.get("branchId") ?? ""),
      academicYearId: String(formData.get("academicYearId") ?? ""),
      courseId: String(formData.get("courseId") ?? ""),
      batchId: String(formData.get("batchId") ?? ""),
      startDate: String(formData.get("startDate") ?? ""),
      endDate: String(formData.get("endDate") ?? ""),
      registrationDeadline: String(formData.get("registrationDeadline") ?? ""),
      isActive:
        rawIsActive === null
          ? true
          : rawIsActive === "true" || rawIsActive === "on",
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted examination fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const updated = await updateExaminationRecord(ctx, parsed.data);

    revalidatePath(`/erp/exams/${updated.id}`);
    revalidatePath("/erp/exams");
    revalidatePath("/erp/dashboard");

    return {
      ok: true,
      message: `Examination '${updated.code}' updated.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to update examination."),
    };
  }
}

export async function toggleExaminationActiveAction(
  examinationId: string,
  targetActive: boolean
): Promise<Stage4DActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_MANAGE);
    assertNonPortalExamManager(ctx);

    if (!isValidUuid(examinationId)) {
      return { ok: false, message: "Invalid examination identifier." };
    }

    const updated = await toggleExaminationActiveRecord(
      ctx,
      examinationId,
      Boolean(targetActive)
    );

    revalidatePath(`/erp/exams/${updated.id}`);
    revalidatePath("/erp/exams");
    revalidatePath("/erp/dashboard");

    return {
      ok: true,
      message: updated.isActive
        ? `Examination '${updated.code}' activated.`
        : `Examination '${updated.code}' deactivated.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to update examination active status."),
    };
  }
}
