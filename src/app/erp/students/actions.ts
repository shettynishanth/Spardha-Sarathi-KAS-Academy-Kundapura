"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requireApiPermission } from "@/lib/auth/session";
import { canAccessBranch, hasNonPortalPermission } from "@/lib/auth/scope";
import { recordAuditLog } from "@/lib/audit/logger";
import { formatActionError } from "@/lib/db/status";
import { generateNextSequenceCode } from "@/lib/sequences";
import {
  assertAcademicReferencesInInstitute,
  assertActiveBranchInInstitute,
  assertPhoneAvailableForUserInTx,
  ensureAuthAccountBeforeTx,
  revokeRolesAndSuspendIfOrphanedInTx,
  rollbackSupabaseAuthUser,
  suspendSupabaseAuthUser,
  upsertUserAndRoleInTx,
} from "@/lib/services/provisioning";
import { evaluateGuardianUpsertSafety } from "@/lib/services/security-policies";
import { isValidUuid } from "@/lib/validations/ids";
import {
  guardianLinkSchema,
  studentAdmissionSchema,
  studentStatusChangeSchema,
  studentUpdateSchema,
} from "@/lib/validations/stage3";

export interface Stage3ActionState {
  ok: boolean;
  message?: string;
  createdId?: string;
  fieldErrors?: Record<string, string[]>;
}

export async function admitStudentAction(
  _prevState: Stage3ActionState,
  formData: FormData
): Promise<Stage3ActionState> {
  let createdStudentAuthId: string | null = null;
  let createdParentAuthId: string | null = null;

  try {
    const rawBranchId = String(formData.get("branchId") ?? "").trim();
    const ctx = await requireApiPermission(PERMISSIONS.STUDENTS_MANAGE, {
      branchId: rawBranchId || null,
    });

    const parsed = studentAdmissionSchema.safeParse({
      admissionNumber: String(formData.get("admissionNumber") ?? ""),
      fullName: String(formData.get("fullName") ?? ""),
      dateOfBirth: String(formData.get("dateOfBirth") ?? ""),
      gender: formData.get("gender")
        ? String(formData.get("gender"))
        : undefined,
      email: String(formData.get("email") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      alternatePhone: String(formData.get("alternatePhone") ?? ""),
      address: String(formData.get("address") ?? ""),
      city: String(formData.get("city") ?? ""),
      state: String(formData.get("state") ?? ""),
      pincode: String(formData.get("pincode") ?? ""),
      branchId: rawBranchId,
      academicYearId: String(formData.get("academicYearId") ?? ""),
      courseId: String(formData.get("courseId") ?? ""),
      batchId: String(formData.get("batchId") ?? ""),
      admissionDate: String(formData.get("admissionDate") ?? ""),
      previousEducation: String(formData.get("previousEducation") ?? ""),
      qualification: String(formData.get("qualification") ?? ""),
      targetExam: String(formData.get("targetExam") ?? ""),
      academicStatus: String(formData.get("academicStatus") ?? "ACTIVE"),
      initialPassword: String(formData.get("initialPassword") ?? ""),
      guardianFullName: String(formData.get("guardianFullName") ?? ""),
      guardianRelationship: String(
        formData.get("guardianRelationship") ?? "GUARDIAN"
      ),
      guardianPhone: String(formData.get("guardianPhone") ?? ""),
      guardianEmail: String(formData.get("guardianEmail") ?? ""),
      guardianAddress: String(formData.get("guardianAddress") ?? ""),
      guardianIsEmergencyContact:
        formData.get("guardianIsEmergencyContact") === "on",
      createParentPortalAccount:
        formData.get("createParentPortalAccount") === "on",
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted admission form fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;

    // Verify branch, academic year, course, and batch belong to institute/branch
    const branch = await assertActiveBranchInInstitute(
      ctx.instituteId,
      input.branchId
    );
    await assertAcademicReferencesInInstitute({
      instituteId: ctx.instituteId,
      branchId: input.branchId,
      academicYearId: input.academicYearId,
      courseId: input.courseId || null,
      batchId: input.batchId || null,
    });

    if (input.admissionNumber) {
      const duplicate = await prisma.student.findFirst({
        where: {
          instituteId: ctx.instituteId,
          admissionNumber: input.admissionNumber,
        },
        select: { id: true },
      });
      if (duplicate) {
        return {
          ok: false,
          message: `Admission number '${input.admissionNumber}' already exists.`,
          fieldErrors: {
            admissionNumber: ["This admission number is already assigned."],
          },
        };
      }
    }

    // Ensure student email belongs to this institute (if existing) and isn't already linked
    const existingStudentUser = await prisma.user.findUnique({
      where: { email: input.email },
      select: {
        id: true,
        authUserId: true,
        instituteId: true,
        status: true,
        studentProfile: { select: { id: true } },
      },
    });
    if (existingStudentUser && existingStudentUser.instituteId !== ctx.instituteId) {
      return {
        ok: false,
        message: "This student email is registered to a different institute.",
        fieldErrors: { email: ["Email belongs to another institute."] },
      };
    }
    if (existingStudentUser && existingStudentUser.status !== "ACTIVE") {
      return {
        ok: false,
        message:
          "This email belongs to a suspended or inactive user account. Reactivate the account before admitting.",
        fieldErrors: { email: ["Existing account is suspended or inactive."] },
      };
    }
    if (existingStudentUser?.studentProfile) {
      return {
        ok: false,
        message: "A student profile with this email already exists.",
        fieldErrors: { email: ["Email is already registered to a student."] },
      };
    }

    // Pre-validate guardian phone upsert & Parent Portal link BEFORE creating any Supabase Auth users
    const existingGuardian = await prisma.guardian.findUnique({
      where: {
        instituteId_phone: {
          instituteId: ctx.instituteId,
          phone: input.guardianPhone,
        },
      },
      include: {
        students: {
          select: { student: { select: { branchId: true, deletedAt: true } } },
        },
      },
    });

    let existingParentUser: {
      id: string;
      authUserId: string;
      instituteId: string;
      status: string;
      guardianProfile: { id: string } | null;
    } | null = null;

    if (input.createParentPortalAccount) {
      if (!input.guardianEmail) {
        return {
          ok: false,
          message: "Guardian email is required to create a Parent Portal account.",
          fieldErrors: { guardianEmail: ["Required for Parent Portal login."] },
        };
      }
      existingParentUser = await prisma.user.findUnique({
        where: { email: input.guardianEmail },
        select: {
          id: true,
          authUserId: true,
          instituteId: true,
          status: true,
          guardianProfile: { select: { id: true } },
        },
      });
      if (existingParentUser && existingParentUser.instituteId !== ctx.instituteId) {
        return {
          ok: false,
          message: "Guardian email is registered to a different institute.",
          fieldErrors: { guardianEmail: ["Email belongs to another institute."] },
        };
      }
      if (existingParentUser && existingParentUser.status !== "ACTIVE") {
        return {
          ok: false,
          message:
            "Guardian email belongs to a suspended or inactive user account.",
          fieldErrors: { guardianEmail: ["Existing account is suspended or inactive."] },
        };
      }
      if (
        existingParentUser?.guardianProfile &&
        (!existingGuardian ||
          existingParentUser.guardianProfile.id !== existingGuardian.id)
      ) {
        return {
          ok: false,
          message:
            "This guardian email is already linked to a different guardian phone profile.",
          fieldErrors: { guardianEmail: ["Email linked to another guardian."] },
        };
      }
    }

    const guardianSafety = evaluateGuardianUpsertSafety({
      existingGuardian: existingGuardian
        ? {
            id: existingGuardian.id,
            userId: existingGuardian.userId,
            wards: existingGuardian.students.map((s) => s.student),
          }
        : null,
      actor: ctx,
      createParentPortalAccount: input.createParentPortalAccount,
      candidateParentUserId: existingParentUser?.id ?? null,
    });
    if (!guardianSafety.allowed) {
      return {
        ok: false,
        message:
          guardianSafety.reason ??
          "Guardian portal account conflict detected.",
      };
    }

    const studentAuthRes = await ensureAuthAccountBeforeTx({
      email: input.email,
      fullName: input.fullName,
      expectedInstituteId: ctx.instituteId,
      initialPassword: input.initialPassword,
      existingUserLookup: async () =>
        existingStudentUser
          ? {
              id: existingStudentUser.id,
              authUserId: existingStudentUser.authUserId,
              instituteId: existingStudentUser.instituteId,
            }
          : null,
    });
    createdStudentAuthId = studentAuthRes.newAuthUserId;

    let parentAuthRes: { existingUserId: string | null; newAuthUserId: string | null } | null =
      null;
    if (input.createParentPortalAccount && input.guardianEmail) {
      parentAuthRes = await ensureAuthAccountBeforeTx({
        email: input.guardianEmail,
        fullName: input.guardianFullName,
        expectedInstituteId: ctx.instituteId,
        existingUserLookup: async () =>
          existingParentUser
            ? {
                id: existingParentUser.id,
                authUserId: existingParentUser.authUserId,
                instituteId: existingParentUser.instituteId,
              }
            : null,
      });
      createdParentAuthId = parentAuthRes.newAuthUserId;
    }

    const admissionYear = input.admissionDate.slice(0, 4);

    const createdStudent = await prisma.$transaction(async (tx) => {
      const admissionNumber =
        input.admissionNumber ||
        (await generateNextSequenceCode(tx, {
          instituteId: ctx.instituteId,
          scopeKey: `ADM:${admissionYear}:${branch.code}`,
          prefix: `ADM-${admissionYear}-${branch.code}`,
          padLength: 4,
        }));

      const studentUserId = await upsertUserAndRoleInTx(tx, {
        instituteId: ctx.instituteId,
        branchId: input.branchId,
        email: input.email,
        fullName: input.fullName,
        phone: input.phone,
        roleCode: "STUDENT",
        assignedById: ctx.userId,
        existingUserId: studentAuthRes.existingUserId,
        newAuthUserId: studentAuthRes.newAuthUserId,
      });

      const student = await tx.student.create({
        data: {
          userId: studentUserId,
          instituteId: ctx.instituteId,
          branchId: input.branchId,
          academicYearId: input.academicYearId,
          courseId: input.courseId || null,
          batchId: input.batchId || null,
          admissionNumber,
          dateOfBirth: input.dateOfBirth
            ? new Date(`${input.dateOfBirth}T00:00:00.000Z`)
            : null,
          gender: input.gender ?? null,
          phone: input.phone,
          alternatePhone: input.alternatePhone || null,
          address: input.address,
          city: input.city,
          state: input.state,
          pincode: input.pincode,
          previousEducation: input.previousEducation || null,
          qualification: input.qualification || null,
          targetExam: input.targetExam || null,
          academicStatus: input.academicStatus,
          admissionDate: new Date(`${input.admissionDate}T00:00:00.000Z`),
        },
      });

      await tx.studentEnrollmentHistory.create({
        data: {
          studentId: student.id,
          branchId: input.branchId,
          academicYearId: input.academicYearId,
          courseId: input.courseId || null,
          batchId: input.batchId || null,
          effectiveFrom: new Date(`${input.admissionDate}T00:00:00.000Z`),
          isCurrent: true,
          status: input.academicStatus,
          notes: "Initial admission enrolment",
        },
      });

      await tx.studentStatusHistory.create({
        data: {
          studentId: student.id,
          previousStatus: input.academicStatus,
          newStatus: input.academicStatus,
          reason: "Initial admission",
          changedById: ctx.userId,
        },
      });

      let parentUserId: string | null = null;
      if (parentAuthRes && input.guardianEmail) {
        parentUserId = await upsertUserAndRoleInTx(tx, {
          instituteId: ctx.instituteId,
          branchId: input.branchId,
          email: input.guardianEmail,
          fullName: input.guardianFullName,
          phone: input.guardianPhone,
          roleCode: "PARENT",
          assignedById: ctx.userId,
          existingUserId: parentAuthRes.existingUserId,
          newAuthUserId: parentAuthRes.newAuthUserId,
        });
      }

      const guardian = await tx.guardian.upsert({
        where: {
          instituteId_phone: {
            instituteId: ctx.instituteId,
            phone: input.guardianPhone,
          },
        },
        update: guardianSafety.preserveExistingDetails
          ? {}
          : {
              fullName: input.guardianFullName,
              email: input.guardianEmail || undefined,
              address: input.guardianAddress || undefined,
              ...(parentUserId && !existingGuardian?.userId
                ? { userId: parentUserId }
                : {}),
            },
        create: {
          instituteId: ctx.instituteId,
          userId: parentUserId,
          fullName: input.guardianFullName,
          phone: input.guardianPhone,
          email: input.guardianEmail || null,
          address: input.guardianAddress || null,
        },
      });

      await tx.studentGuardian.create({
        data: {
          studentId: student.id,
          guardianId: guardian.id,
          relationship: input.guardianRelationship,
          isPrimaryContact: true,
          isEmergencyContact: input.guardianIsEmergencyContact,
          receivesAlerts: true,
        },
      });

      return student;
    });

    await recordAuditLog({
      ctx,
      branchId: input.branchId,
      action: "STUDENT_ADMITTED",
      entityType: "Student",
      entityId: createdStudent.id,
      metadata: {
        admissionNumber: createdStudent.admissionNumber,
        fullName: input.fullName,
        branchId: input.branchId,
      },
    });

    revalidatePath("/erp/students");
    revalidatePath("/erp/dashboard");

    return {
      ok: true,
      createdId: createdStudent.id,
      message: `Student admitted successfully (${createdStudent.admissionNumber}).`,
    };
  } catch (err) {
    await rollbackSupabaseAuthUser(createdStudentAuthId);
    await rollbackSupabaseAuthUser(createdParentAuthId);
    return {
      ok: false,
      message: formatActionError(err, "Failed to admit student."),
    };
  }
}

export async function updateStudentAction(
  _prevState: Stage3ActionState,
  formData: FormData
): Promise<Stage3ActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.STUDENTS_MANAGE);

    const parsed = studentUpdateSchema.safeParse({
      studentId: String(formData.get("studentId") ?? ""),
      fullName: String(formData.get("fullName") ?? ""),
      dateOfBirth: String(formData.get("dateOfBirth") ?? ""),
      gender: formData.get("gender")
        ? String(formData.get("gender"))
        : undefined,
      phone: String(formData.get("phone") ?? ""),
      alternatePhone: String(formData.get("alternatePhone") ?? ""),
      address: String(formData.get("address") ?? ""),
      city: String(formData.get("city") ?? ""),
      state: String(formData.get("state") ?? ""),
      pincode: String(formData.get("pincode") ?? ""),
      branchId: String(formData.get("branchId") ?? ""),
      academicYearId: String(formData.get("academicYearId") ?? ""),
      courseId: String(formData.get("courseId") ?? ""),
      batchId: String(formData.get("batchId") ?? ""),
      previousEducation: String(formData.get("previousEducation") ?? ""),
      qualification: String(formData.get("qualification") ?? ""),
      targetExam: String(formData.get("targetExam") ?? ""),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please review the highlighted fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;
    const existing = await prisma.student.findUnique({
      where: { id: input.studentId },
      select: {
        id: true,
        userId: true,
        instituteId: true,
        branchId: true,
        courseId: true,
        batchId: true,
        academicYearId: true,
        academicStatus: true,
        deletedAt: true,
      },
    });

    if (!existing || existing.deletedAt || existing.instituteId !== ctx.instituteId) {
      return { ok: false, message: "Student record not found." };
    }

    if (
      !canAccessBranch(ctx, existing.branchId) ||
      !canAccessBranch(ctx, input.branchId)
    ) {
      return {
        ok: false,
        message: "Forbidden: you cannot move or edit students outside your branch scope.",
      };
    }

    await assertActiveBranchInInstitute(ctx.instituteId, input.branchId);
    await assertAcademicReferencesInInstitute({
      instituteId: ctx.instituteId,
      branchId: input.branchId,
      academicYearId: input.academicYearId || null,
      courseId: input.courseId || null,
      batchId: input.batchId || null,
    });

    const academicChanged =
      existing.branchId !== input.branchId ||
      (existing.academicYearId ?? "") !== (input.academicYearId ?? "") ||
      (existing.courseId ?? "") !== (input.courseId ?? "") ||
      (existing.batchId ?? "") !== (input.batchId ?? "");

    await prisma.$transaction(async (tx) => {
      await assertPhoneAvailableForUserInTx(tx, input.phone, existing.userId);
      await tx.user.update({
        where: { id: existing.userId },
        data: {
          fullName: input.fullName,
          phone: input.phone,
          defaultBranchId: input.branchId,
        },
      });

      await tx.student.update({
        where: { id: existing.id },
        data: {
          branchId: input.branchId,
          academicYearId: input.academicYearId || null,
          courseId: input.courseId || null,
          batchId: input.batchId || null,
          dateOfBirth: input.dateOfBirth
            ? new Date(`${input.dateOfBirth}T00:00:00.000Z`)
            : null,
          gender: input.gender ?? null,
          phone: input.phone,
          alternatePhone: input.alternatePhone || null,
          address: input.address,
          city: input.city,
          state: input.state,
          pincode: input.pincode,
          previousEducation: input.previousEducation || null,
          qualification: input.qualification || null,
          targetExam: input.targetExam || null,
        },
      });

      if (academicChanged) {
        await tx.studentEnrollmentHistory.updateMany({
          where: { studentId: existing.id, isCurrent: true },
          data: {
            isCurrent: false,
            effectiveTo: new Date(),
            status:
              existing.branchId !== input.branchId ? "TRANSFERRED" : "COMPLETED",
          },
        });

        await tx.studentEnrollmentHistory.create({
          data: {
            studentId: existing.id,
            branchId: input.branchId,
            academicYearId: input.academicYearId || null,
            courseId: input.courseId || null,
            batchId: input.batchId || null,
            effectiveFrom: new Date(),
            isCurrent: true,
            status: existing.academicStatus,
            notes: "Academic/Batch assignment updated",
          },
        });
      }
    });

    await recordAuditLog({
      ctx,
      branchId: input.branchId,
      action: "STUDENT_UPDATED",
      entityType: "Student",
      entityId: existing.id,
      metadata: {
        academicChanged,
        fromBranchId: existing.branchId,
        toBranchId: input.branchId,
      },
    });

    revalidatePath(`/erp/students/${existing.id}`);
    revalidatePath("/erp/students");
    return { ok: true, message: "Student profile updated." };
  } catch (err) {
    return { ok: false, message: formatActionError(err, "Update failed.") };
  }
}

export async function changeStudentStatusAction(
  _prevState: Stage3ActionState,
  formData: FormData
): Promise<Stage3ActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.STUDENTS_MANAGE);
    const parsed = studentStatusChangeSchema.safeParse({
      studentId: String(formData.get("studentId") ?? ""),
      newStatus: String(formData.get("newStatus") ?? ""),
      reason: String(formData.get("reason") ?? ""),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Invalid status update.",
      };
    }

    const existing = await prisma.student.findUnique({
      where: { id: parsed.data.studentId },
      select: {
        id: true,
        userId: true,
        instituteId: true,
        branchId: true,
        academicStatus: true,
        deletedAt: true,
      },
    });

    if (!existing || existing.deletedAt || existing.instituteId !== ctx.instituteId) {
      return { ok: false, message: "Student not found." };
    }

    if (!canAccessBranch(ctx, existing.branchId)) {
      return { ok: false, message: "Forbidden: cross-branch status change denied." };
    }

    if (existing.academicStatus === parsed.data.newStatus) {
      return { ok: false, message: "Student already has this status." };
    }

    const isSuspending = parsed.data.newStatus === "SUSPENDED";

    const revocation = await prisma.$transaction(async (tx) => {
      await tx.student.update({
        where: { id: existing.id },
        data: { academicStatus: parsed.data.newStatus },
      });

      await tx.studentStatusHistory.create({
        data: {
          studentId: existing.id,
          previousStatus: existing.academicStatus,
          newStatus: parsed.data.newStatus,
          reason: parsed.data.reason,
          changedById: ctx.userId,
        },
      });

      if (isSuspending) {
        return revokeRolesAndSuspendIfOrphanedInTx(tx, {
          userId: existing.userId,
          instituteId: ctx.instituteId,
          roleCodesToRevoke: ["STUDENT"],
          isActorSuperAdmin: ctx.roles.includes("SUPER_ADMIN"),
        });
      }

      return null;
    });

    if (revocation?.userSuspended) {
      await suspendSupabaseAuthUser(revocation.authUserId);
    }

    await recordAuditLog({
      ctx,
      branchId: existing.branchId,
      action: "STUDENT_STATUS_CHANGED",
      entityType: "Student",
      entityId: existing.id,
      metadata: {
        previousStatus: existing.academicStatus,
        newStatus: parsed.data.newStatus,
        reason: parsed.data.reason,
      },
    });

    revalidatePath(`/erp/students/${existing.id}`);
    revalidatePath("/erp/students");
    revalidatePath("/erp/dashboard");
    return { ok: true, message: `Status updated to ${parsed.data.newStatus}.` };
  } catch (err) {
    return { ok: false, message: formatActionError(err, "Failed to change status.") };
  }
}

export async function linkGuardianAction(
  _prevState: Stage3ActionState,
  formData: FormData
): Promise<Stage3ActionState> {
  let createdParentAuthId: string | null = null;

  try {
    const ctx = await requireApiPermission(PERMISSIONS.GUARDIANS_MANAGE);
    const parsed = guardianLinkSchema.safeParse({
      studentId: String(formData.get("studentId") ?? ""),
      fullName: String(formData.get("fullName") ?? ""),
      relationship: String(formData.get("relationship") ?? "GUARDIAN"),
      phone: String(formData.get("phone") ?? ""),
      email: String(formData.get("email") ?? ""),
      address: String(formData.get("address") ?? ""),
      isPrimaryContact: formData.get("isPrimaryContact") === "on",
      isEmergencyContact: formData.get("isEmergencyContact") === "on",
      receivesAlerts: formData.get("receivesAlerts") === "on",
      createParentPortalAccount:
        formData.get("createParentPortalAccount") === "on",
      parentPassword: String(formData.get("parentPassword") ?? ""),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Invalid guardian fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;
    const student = await prisma.student.findUnique({
      where: { id: input.studentId },
      select: { id: true, instituteId: true, branchId: true, deletedAt: true },
    });

    if (!student || student.deletedAt || student.instituteId !== ctx.instituteId) {
      return { ok: false, message: "Student not found." };
    }
    if (!canAccessBranch(ctx, student.branchId)) {
      return { ok: false, message: "Forbidden: cross-branch guardian link denied." };
    }

    const existingGuardian = await prisma.guardian.findUnique({
      where: {
        instituteId_phone: {
          instituteId: ctx.instituteId,
          phone: input.phone,
        },
      },
      include: {
        students: {
          select: { student: { select: { branchId: true, deletedAt: true } } },
        },
      },
    });

    let existingParentUser: {
      id: string;
      authUserId: string;
      instituteId: string;
      status: string;
      guardianProfile: { id: string } | null;
    } | null = null;

    if (input.createParentPortalAccount) {
      if (!input.email) {
        return {
          ok: false,
          message: "Guardian email is required to enable Parent Portal access.",
        };
      }
      existingParentUser = await prisma.user.findUnique({
        where: { email: input.email },
        select: {
          id: true,
          authUserId: true,
          instituteId: true,
          status: true,
          guardianProfile: { select: { id: true } },
        },
      });
      if (existingParentUser && existingParentUser.instituteId !== ctx.instituteId) {
        return {
          ok: false,
          message: "This email is registered to a different institute.",
          fieldErrors: { email: ["Email belongs to another institute."] },
        };
      }
      if (existingParentUser && existingParentUser.status !== "ACTIVE") {
        return {
          ok: false,
          message:
            "Guardian email belongs to a suspended or inactive user account.",
          fieldErrors: { email: ["Existing account is suspended or inactive."] },
        };
      }
      if (
        existingParentUser?.guardianProfile &&
        (!existingGuardian ||
          existingParentUser.guardianProfile.id !== existingGuardian.id)
      ) {
        return {
          ok: false,
          message:
            "This email is already linked to a different guardian phone profile.",
          fieldErrors: { email: ["Email linked to another guardian."] },
        };
      }
    }

    const guardianSafety = evaluateGuardianUpsertSafety({
      existingGuardian: existingGuardian
        ? {
            id: existingGuardian.id,
            userId: existingGuardian.userId,
            wards: existingGuardian.students.map((s) => s.student),
          }
        : null,
      actor: ctx,
      createParentPortalAccount: input.createParentPortalAccount,
      candidateParentUserId: existingParentUser?.id ?? null,
    });
    if (!guardianSafety.allowed) {
      return {
        ok: false,
        message:
          guardianSafety.reason ??
          "Guardian portal account conflict detected.",
      };
    }

    let parentAuthRes: { existingUserId: string | null; newAuthUserId: string | null } | null =
      null;
    if (input.createParentPortalAccount && input.email) {
      parentAuthRes = await ensureAuthAccountBeforeTx({
        email: input.email,
        fullName: input.fullName,
        expectedInstituteId: ctx.instituteId,
        initialPassword: input.parentPassword,
        existingUserLookup: async () =>
          existingParentUser
            ? {
                id: existingParentUser.id,
                authUserId: existingParentUser.authUserId,
                instituteId: existingParentUser.instituteId,
              }
            : null,
      });
      createdParentAuthId = parentAuthRes.newAuthUserId;
    }

    await prisma.$transaction(async (tx) => {
      let parentUserId: string | null = null;
      if (parentAuthRes && input.email) {
        parentUserId = await upsertUserAndRoleInTx(tx, {
          instituteId: ctx.instituteId,
          branchId: student.branchId,
          email: input.email,
          fullName: input.fullName,
          phone: input.phone,
          roleCode: "PARENT",
          assignedById: ctx.userId,
          existingUserId: parentAuthRes.existingUserId,
          newAuthUserId: parentAuthRes.newAuthUserId,
        });
      }

      const guardian = await tx.guardian.upsert({
        where: {
          instituteId_phone: {
            instituteId: ctx.instituteId,
            phone: input.phone,
          },
        },
        update: guardianSafety.preserveExistingDetails
          ? {}
          : {
              fullName: input.fullName,
              email: input.email || undefined,
              address: input.address || undefined,
              ...(parentUserId && !existingGuardian?.userId
                ? { userId: parentUserId }
                : {}),
            },
        create: {
          instituteId: ctx.instituteId,
          userId: parentUserId,
          fullName: input.fullName,
          phone: input.phone,
          email: input.email || null,
          address: input.address || null,
        },
      });

      if (input.isPrimaryContact) {
        await tx.studentGuardian.updateMany({
          where: { studentId: student.id, isPrimaryContact: true },
          data: { isPrimaryContact: false },
        });
      }

      await tx.studentGuardian.upsert({
        where: {
          studentId_guardianId: {
            studentId: student.id,
            guardianId: guardian.id,
          },
        },
        update: {
          relationship: input.relationship,
          isPrimaryContact: input.isPrimaryContact,
          isEmergencyContact: input.isEmergencyContact,
          receivesAlerts: input.receivesAlerts,
        },
        create: {
          studentId: student.id,
          guardianId: guardian.id,
          relationship: input.relationship,
          isPrimaryContact: input.isPrimaryContact,
          isEmergencyContact: input.isEmergencyContact,
          receivesAlerts: input.receivesAlerts,
        },
      });
    });

    await recordAuditLog({
      ctx,
      branchId: student.branchId,
      action: "GUARDIAN_LINKED",
      entityType: "Student",
      entityId: student.id,
      metadata: {
        guardianPhone: input.phone,
        relationship: input.relationship,
        portalEnabled: input.createParentPortalAccount,
      },
    });

    revalidatePath(`/erp/students/${student.id}`);
    revalidatePath("/erp/guardians");
    return { ok: true, message: "Guardian linked successfully." };
  } catch (err) {
    await rollbackSupabaseAuthUser(createdParentAuthId);
    return {
      ok: false,
      message: formatActionError(err, "Failed to link guardian."),
    };
  }
}

export async function unlinkGuardianAction(
  studentId: string,
  guardianId: string
): Promise<Stage3ActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.GUARDIANS_MANAGE);
    if (!isValidUuid(studentId) || !isValidUuid(guardianId)) {
      return { ok: false, message: "Invalid student or guardian identifier." };
    }
    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, instituteId: true, branchId: true, deletedAt: true },
    });

    if (!student || student.deletedAt || student.instituteId !== ctx.instituteId) {
      return { ok: false, message: "Student not found." };
    }
    if (!canAccessBranch(ctx, student.branchId)) {
      return { ok: false, message: "Forbidden: cross-branch guardian update denied." };
    }

    await prisma.studentGuardian.deleteMany({
      where: { studentId: student.id, guardianId },
    });

    await recordAuditLog({
      ctx,
      branchId: student.branchId,
      action: "GUARDIAN_UNLINKED",
      entityType: "Student",
      entityId: student.id,
      metadata: { guardianId },
    });

    revalidatePath(`/erp/students/${student.id}`);
    revalidatePath(`/erp/guardians/${guardianId}`);
    revalidatePath("/erp/guardians");
    return { ok: true, message: "Guardian unlinked from student." };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to unlink guardian."),
    };
  }
}

export async function setPrimaryGuardianAction(
  studentId: string,
  guardianId: string
): Promise<Stage3ActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.GUARDIANS_MANAGE);
    if (!isValidUuid(studentId) || !isValidUuid(guardianId)) {
      return { ok: false, message: "Invalid student or guardian identifier." };
    }
    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, instituteId: true, branchId: true, deletedAt: true },
    });

    if (!student || student.deletedAt || student.instituteId !== ctx.instituteId) {
      return { ok: false, message: "Student not found." };
    }
    if (!canAccessBranch(ctx, student.branchId)) {
      return { ok: false, message: "Forbidden: cross-branch guardian update denied." };
    }

    await prisma.$transaction(async (tx) => {
      await tx.studentGuardian.updateMany({
        where: { studentId: student.id, isPrimaryContact: true },
        data: { isPrimaryContact: false },
      });
      await tx.studentGuardian.updateMany({
        where: { studentId: student.id, guardianId },
        data: { isPrimaryContact: true },
      });
    });

    await recordAuditLog({
      ctx,
      branchId: student.branchId,
      action: "PRIMARY_GUARDIAN_UPDATED",
      entityType: "Student",
      entityId: student.id,
      metadata: { guardianId },
    });

    revalidatePath(`/erp/students/${student.id}`);
    revalidatePath(`/erp/guardians/${guardianId}`);
    return { ok: true, message: "Primary guardian updated." };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to update primary guardian."),
    };
  }
}

export async function archiveDocumentAction(documentId: string): Promise<Stage3ActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.DOCUMENTS_ARCHIVE);
    if (!hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_ARCHIVE)) {
      return { ok: false, message: "Forbidden: insufficient document archive role." };
    }
    if (!isValidUuid(documentId)) {
      return { ok: false, message: "Invalid document identifier." };
    }
    const doc = await prisma.documentRecord.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        instituteId: true,
        branchId: true,
        ownerType: true,
        studentId: true,
        facultyId: true,
        staffId: true,
        category: true,
        status: true,
      },
    });

    if (!doc || doc.instituteId !== ctx.instituteId) {
      return { ok: false, message: "Document not found." };
    }
    if (doc.status !== "ACTIVE") {
      return { ok: false, message: "Document is already archived." };
    }
    if (!canAccessBranch(ctx, doc.branchId)) {
      return { ok: false, message: "Forbidden: cross-branch document archive denied." };
    }

    await prisma.$transaction(async (tx) => {
      await tx.documentRecord.update({
        where: { id: doc.id },
        data: {
          status: "ARCHIVED",
          archivedById: ctx.userId,
          archivedAt: new Date(),
        },
      });

      if (doc.category === "PROFILE_PHOTO") {
        if (doc.studentId) {
          await tx.student.updateMany({
            where: { id: doc.studentId, photoDocumentId: doc.id },
            data: { photoDocumentId: null },
          });
        }
        if (doc.staffId) {
          await tx.staff.updateMany({
            where: { id: doc.staffId, photoDocumentId: doc.id },
            data: { photoDocumentId: null },
          });
        }
      }
    });

    await recordAuditLog({
      ctx,
      branchId: doc.branchId,
      action: "DOCUMENT_ARCHIVED",
      entityType: "DocumentRecord",
      entityId: doc.id,
    });

    if (doc.studentId) revalidatePath(`/erp/students/${doc.studentId}`);
    if (doc.facultyId) revalidatePath(`/erp/faculty/${doc.facultyId}`);
    if (doc.staffId) revalidatePath(`/erp/staff/${doc.staffId}`);

    return { ok: true, message: "Document archived." };
  } catch (err) {
    return { ok: false, message: formatActionError(err, "Archive failed.") };
  }
}
