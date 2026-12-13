"use server";

import { revalidatePath } from "next/cache";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requireApiPermission } from "@/lib/auth/session";
import { formatActionError } from "@/lib/db/status";
import { isValidUuid } from "@/lib/validations/ids";
import {
  examinationCreateSchema,
  examinationUpdateSchema,
  examRegisterBulkSchema,
  examRegisterSingleSchema,
  examRegistrationCancelSchema,
  examRegistrationReactivateSchema,
  examSubjectCreateSchema,
  examSubjectReorderSchema,
  examSubjectUpdateSchema,
} from "@/lib/validations/stage4d";
import {
  assertNonPortalExamManager,
  createExaminationRecord,
  toggleExaminationActiveRecord,
  updateExaminationRecord,
} from "@/lib/services/examinations";
import {
  createExamSubject,
  deleteExamSubject,
  reorderExamSubjects,
  updateExamSubject,
  type CrossExamTimetableConflict,
} from "@/lib/services/examination-phase4";
import {
  assertNonPortalExamRegistrar,
  bulkRegisterExamStudents,
  cancelExamRegistration,
  reactivateExamRegistration,
  registerExamStudent,
  type BulkRegistrationSummary,
} from "@/lib/services/examination-registration";

export interface Stage4DActionState {
  ok: boolean;
  message?: string;
  createdId?: string;
  fieldErrors?: Record<string, string[]>;
  warnings?: CrossExamTimetableConflict[];
  summary?: BulkRegistrationSummary;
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

function readOptionalNumericInput(value: FormDataEntryValue | null): string | undefined {
  const trimmed = String(value ?? "").trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export async function createExamSubjectAction(
  _prevState: Stage4DActionState,
  formData: FormData
): Promise<Stage4DActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_MANAGE);
    assertNonPortalExamManager(ctx);

    const parsed = examSubjectCreateSchema.safeParse({
      examinationId: String(formData.get("examinationId") ?? ""),
      subjectCode: String(formData.get("subjectCode") ?? ""),
      subjectName: String(formData.get("subjectName") ?? ""),
      maxMarks: readOptionalNumericInput(formData.get("maxMarks")),
      passingMarks: readOptionalNumericInput(formData.get("passingMarks")),
      examDate: String(formData.get("examDate") ?? ""),
      startTime: String(formData.get("startTime") ?? ""),
      endTime: String(formData.get("endTime") ?? ""),
      durationMinutes: readOptionalNumericInput(formData.get("durationMinutes")),
      instructions: String(formData.get("instructions") ?? ""),
      displayOrder: readOptionalNumericInput(formData.get("displayOrder")),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted subject fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const created = await createExamSubject(ctx, parsed.data);

    revalidatePath(`/erp/exams/${parsed.data.examinationId}`);
    revalidatePath("/erp/exams");

    const warningNote =
      created.conflicts.length > 0
        ? ` Note: ${created.conflicts.length} cross-examination timetable conflict(s) detected.`
        : "";

    return {
      ok: true,
      createdId: created.subject.id,
      message: `Subject '${created.subject.subjectCode}' added to examination.${warningNote}`,
      warnings: created.conflicts,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to create examination subject."),
    };
  }
}

export async function updateExamSubjectAction(
  _prevState: Stage4DActionState,
  formData: FormData
): Promise<Stage4DActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_MANAGE);
    assertNonPortalExamManager(ctx);

    const parsed = examSubjectUpdateSchema.safeParse({
      examinationId: String(formData.get("examinationId") ?? ""),
      subjectId: String(formData.get("subjectId") ?? ""),
      subjectCode: String(formData.get("subjectCode") ?? ""),
      subjectName: String(formData.get("subjectName") ?? ""),
      maxMarks: readOptionalNumericInput(formData.get("maxMarks")),
      passingMarks: readOptionalNumericInput(formData.get("passingMarks")),
      examDate: String(formData.get("examDate") ?? ""),
      startTime: String(formData.get("startTime") ?? ""),
      endTime: String(formData.get("endTime") ?? ""),
      durationMinutes: readOptionalNumericInput(formData.get("durationMinutes")),
      instructions: String(formData.get("instructions") ?? ""),
      displayOrder: readOptionalNumericInput(formData.get("displayOrder")),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted subject fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const updated = await updateExamSubject(ctx, parsed.data);

    revalidatePath(`/erp/exams/${parsed.data.examinationId}`);
    revalidatePath("/erp/exams");

    const warningNote =
      updated.conflicts.length > 0
        ? ` Note: ${updated.conflicts.length} cross-examination timetable conflict(s) detected.`
        : "";

    return {
      ok: true,
      message: `Subject '${updated.subject.subjectCode}' updated.${warningNote}`,
      warnings: updated.conflicts,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to update examination subject."),
    };
  }
}

export async function deleteExamSubjectAction(
  examinationId: string,
  subjectId: string
): Promise<Stage4DActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_MANAGE);
    assertNonPortalExamManager(ctx);

    if (!isValidUuid(examinationId)) {
      return { ok: false, message: "Invalid examination identifier." };
    }
    if (!isValidUuid(subjectId)) {
      return { ok: false, message: "Invalid subject identifier." };
    }

    const deleted = await deleteExamSubject(ctx, examinationId, subjectId);

    revalidatePath(`/erp/exams/${examinationId}`);
    revalidatePath("/erp/exams");

    return {
      ok: true,
      message: `Subject '${deleted.subjectCode}' removed from examination.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to delete examination subject."),
    };
  }
}

export async function reorderExamSubjectsAction(
  examinationId: string,
  orderedSubjectIds: string[]
): Promise<Stage4DActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_MANAGE);
    assertNonPortalExamManager(ctx);

    const parsed = examSubjectReorderSchema.safeParse({
      examinationId,
      orderedSubjectIds,
    });
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Invalid subject ordering request.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    await reorderExamSubjects(ctx, parsed.data);

    revalidatePath(`/erp/exams/${examinationId}`);
    revalidatePath("/erp/exams");

    return {
      ok: true,
      message: "Examination subject order updated.",
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to reorder examination subjects."),
    };
  }
}

export async function registerExamStudentAction(
  examinationId: string,
  studentId: string
): Promise<Stage4DActionState> {
  try {
    const ctx = await requireApiPermission(
      PERMISSIONS.EXAMINATIONS_REGISTER_STUDENTS
    );
    assertNonPortalExamRegistrar(ctx);

    const parsed = examRegisterSingleSchema.safeParse({
      examinationId,
      studentId,
    });
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Invalid student registration request.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const result = await registerExamStudent(ctx, parsed.data);

    revalidatePath(`/erp/exams/${examinationId}`);
    revalidatePath("/erp/exams");

    return {
      ok: true,
      createdId: result.registration.id,
      message:
        result.mode === "REACTIVATE"
          ? `Student '${result.registration.student.admissionNumber}' registration reactivated.`
          : `Student '${result.registration.student.admissionNumber}' registered for examination.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to register student for examination."),
    };
  }
}

export async function bulkRegisterExamStudentsAction(
  examinationId: string,
  studentIds: string[]
): Promise<Stage4DActionState> {
  try {
    const ctx = await requireApiPermission(
      PERMISSIONS.EXAMINATIONS_REGISTER_STUDENTS
    );
    assertNonPortalExamRegistrar(ctx);

    const parsed = examRegisterBulkSchema.safeParse({
      examinationId,
      studentIds,
    });
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Invalid bulk student registration request.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const summary = await bulkRegisterExamStudents(ctx, parsed.data);

    revalidatePath(`/erp/exams/${examinationId}`);
    revalidatePath("/erp/exams");

    return {
      ok: true,
      summary,
      message: `Bulk registration complete: ${summary.registeredCount} registered, ${summary.reactivatedCount} reactivated, ${summary.alreadyRegisteredCount} already registered.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to bulk register students."),
    };
  }
}

export async function cancelExamRegistrationAction(
  examinationId: string,
  registrationId: string,
  reason: string
): Promise<Stage4DActionState> {
  try {
    const ctx = await requireApiPermission(
      PERMISSIONS.EXAMINATIONS_REGISTER_STUDENTS
    );
    assertNonPortalExamRegistrar(ctx);

    const parsed = examRegistrationCancelSchema.safeParse({
      examinationId,
      registrationId,
      reason,
    });
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Please provide a valid cancellation reason.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const cancelled = await cancelExamRegistration(ctx, parsed.data);

    revalidatePath(`/erp/exams/${examinationId}`);
    revalidatePath("/erp/exams");

    return {
      ok: true,
      message: `Registration for '${cancelled.student.admissionNumber}' cancelled.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to cancel student registration."),
    };
  }
}

export async function reactivateExamRegistrationAction(
  examinationId: string,
  registrationId: string
): Promise<Stage4DActionState> {
  try {
    const ctx = await requireApiPermission(
      PERMISSIONS.EXAMINATIONS_REGISTER_STUDENTS
    );
    assertNonPortalExamRegistrar(ctx);

    const parsed = examRegistrationReactivateSchema.safeParse({
      examinationId,
      registrationId,
    });
    if (!parsed.success) {
      return {
        ok: false,
        message:
          parsed.error.issues[0]?.message ??
          "Invalid registration reactivation request.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const reactivated = await reactivateExamRegistration(ctx, parsed.data);

    revalidatePath(`/erp/exams/${examinationId}`);
    revalidatePath("/erp/exams");

    return {
      ok: true,
      createdId: reactivated.id,
      message: `Registration for '${reactivated.student.admissionNumber}' reactivated.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(
        err,
        "Failed to reactivate student registration."
      ),
    };
  }
}
