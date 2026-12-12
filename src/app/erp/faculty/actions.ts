"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requireApiPermission } from "@/lib/auth/session";
import { canAccessBranch } from "@/lib/auth/scope";
import { recordAuditLog } from "@/lib/audit/logger";
import { formatActionError } from "@/lib/db/status";
import { generateNextSequenceCode } from "@/lib/sequences";
import {
  assertActiveBranchInInstitute,
  assertPhoneAvailableForUserInTx,
  ensureAuthAccountBeforeTx,
  revokeEmploymentAccessIfSeparatedInTx,
  rollbackSupabaseAuthUser,
  suspendSupabaseAuthUser,
  upsertUserAndRoleInTx,
} from "@/lib/services/provisioning";
import { isValidUuid } from "@/lib/validations/ids";
import {
  facultyRegistrationSchema,
  facultyUpdateSchema,
} from "@/lib/validations/stage3";
import type { Stage3ActionState } from "@/app/erp/students/actions";

export async function registerFacultyAction(
  _prevState: Stage3ActionState,
  formData: FormData
): Promise<Stage3ActionState> {
  let createdAuthId: string | null = null;

  try {
    const rawBranchId = String(formData.get("branchId") ?? "").trim();
    const ctx = await requireApiPermission(PERMISSIONS.FACULTY_MANAGE, {
      branchId: rawBranchId || null,
    });

    const parsed = facultyRegistrationSchema.safeParse({
      employeeCode: String(formData.get("employeeCode") ?? ""),
      fullName: String(formData.get("fullName") ?? ""),
      email: String(formData.get("email") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      alternatePhone: String(formData.get("alternatePhone") ?? ""),
      address: String(formData.get("address") ?? ""),
      designation: String(formData.get("designation") ?? ""),
      department: String(formData.get("department") ?? ""),
      qualifications: String(formData.get("qualifications") ?? ""),
      specialization: String(formData.get("specialization") ?? ""),
      subjectsCsv: String(formData.get("subjectsCsv") ?? ""),
      experienceYears: formData.get("experienceYears") ?? 0,
      joiningDate: String(formData.get("joiningDate") ?? ""),
      branchId: rawBranchId,
      employmentType: String(formData.get("employmentType") ?? "FULL_TIME"),
      status: String(formData.get("status") ?? "ACTIVE"),
      bioPublic: String(formData.get("bioPublic") ?? ""),
      isFeaturedPublic: formData.get("isFeaturedPublic") === "on",
      initialPassword: String(formData.get("initialPassword") ?? ""),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted faculty form fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;
    const branch = await prisma.branch.findFirst({
      where: { id: input.branchId, instituteId: ctx.instituteId, isActive: true },
      select: { id: true, code: true },
    });
    if (!branch) {
      return { ok: false, message: "Selected branch is invalid." };
    }

    if (input.employeeCode) {
      const dup = await prisma.staff.findFirst({
        where: { instituteId: ctx.instituteId, employeeCode: input.employeeCode },
        select: { id: true },
      });
      if (dup) {
        return {
          ok: false,
          message: `Employee ID '${input.employeeCode}' already exists.`,
          fieldErrors: { employeeCode: ["Employee ID already assigned."] },
        };
      }
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: input.email },
      select: {
        id: true,
        authUserId: true,
        instituteId: true,
        status: true,
        staffProfile: { select: { id: true } },
      },
    });
    if (existingUser && existingUser.instituteId !== ctx.instituteId) {
      return {
        ok: false,
        message: "This email is registered to a different institute.",
        fieldErrors: { email: ["Email belongs to another institute."] },
      };
    }
    if (existingUser && existingUser.status !== "ACTIVE") {
      return {
        ok: false,
        message:
          "This email belongs to a suspended or inactive user account.",
        fieldErrors: { email: ["Existing account is suspended or inactive."] },
      };
    }
    if (existingUser?.staffProfile) {
      return {
        ok: false,
        message: "An employee profile with this email already exists.",
      };
    }

    const authRes = await ensureAuthAccountBeforeTx({
      email: input.email,
      fullName: input.fullName,
      expectedInstituteId: ctx.instituteId,
      initialPassword: input.initialPassword,
      existingUserLookup: async () =>
        existingUser
          ? {
              id: existingUser.id,
              authUserId: existingUser.authUserId,
              instituteId: existingUser.instituteId,
            }
          : null,
    });
    createdAuthId = authRes.newAuthUserId;

    const subjects = input.subjectsCsv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const created = await prisma.$transaction(async (tx) => {
      const employeeCode =
        input.employeeCode ||
        (await generateNextSequenceCode(tx, {
          instituteId: ctx.instituteId,
          scopeKey: `EMP:${branch.code}`,
          prefix: `EMP-${branch.code}`,
          padLength: 4,
        }));

      const userId = await upsertUserAndRoleInTx(tx, {
        instituteId: ctx.instituteId,
        branchId: input.branchId,
        email: input.email,
        fullName: input.fullName,
        phone: input.phone,
        roleCode: "FACULTY",
        assignedById: ctx.userId,
        existingUserId: authRes.existingUserId,
        newAuthUserId: authRes.newAuthUserId,
      });

      const staff = await tx.staff.create({
        data: {
          userId,
          instituteId: ctx.instituteId,
          branchId: input.branchId,
          employeeCode,
          staffType: "FACULTY",
          designation: input.designation,
          department: input.department || "Academics",
          employmentType: input.employmentType,
          joiningDate: new Date(`${input.joiningDate}T00:00:00.000Z`),
          status: input.status,
          phone: input.phone,
          alternatePhone: input.alternatePhone || null,
          address: input.address || null,
        },
      });

      await tx.staffStatusHistory.create({
        data: {
          staffId: staff.id,
          previousStatus: input.status,
          newStatus: input.status,
          reason: "Initial faculty onboarding",
          changedById: ctx.userId,
        },
      });

      const faculty = await tx.faculty.create({
        data: {
          staffId: staff.id,
          userId,
          instituteId: ctx.instituteId,
          branchId: input.branchId,
          qualifications: input.qualifications,
          specialization: input.specialization,
          subjects,
          experienceYears: input.experienceYears,
          bioPublic: input.bioPublic || null,
          isFeaturedPublic: input.isFeaturedPublic,
        },
      });

      await tx.facultyBranchAssignment.create({
        data: {
          facultyId: faculty.id,
          branchId: input.branchId,
          isPrimary: true,
        },
      });

      return { faculty, employeeCode };
    });

    await recordAuditLog({
      ctx,
      branchId: input.branchId,
      action: "FACULTY_REGISTERED",
      entityType: "Faculty",
      entityId: created.faculty.id,
      metadata: {
        employeeCode: created.employeeCode,
        fullName: input.fullName,
      },
    });

    revalidatePath("/erp/faculty");
    revalidatePath("/erp/staff");
    revalidatePath("/erp/dashboard");

    return {
      ok: true,
      createdId: created.faculty.id,
      message: `Faculty registered (${created.employeeCode}).`,
    };
  } catch (err) {
    await rollbackSupabaseAuthUser(createdAuthId);
    return {
      ok: false,
      message: formatActionError(err, "Failed to register faculty."),
    };
  }
}

export async function updateFacultyAction(
  _prevState: Stage3ActionState,
  formData: FormData
): Promise<Stage3ActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.FACULTY_MANAGE);
    const parsed = facultyUpdateSchema.safeParse({
      facultyId: String(formData.get("facultyId") ?? ""),
      fullName: String(formData.get("fullName") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      alternatePhone: String(formData.get("alternatePhone") ?? ""),
      address: String(formData.get("address") ?? ""),
      designation: String(formData.get("designation") ?? ""),
      department: String(formData.get("department") ?? ""),
      qualifications: String(formData.get("qualifications") ?? ""),
      specialization: String(formData.get("specialization") ?? ""),
      subjectsCsv: String(formData.get("subjectsCsv") ?? ""),
      experienceYears: formData.get("experienceYears") ?? 0,
      branchId: String(formData.get("branchId") ?? ""),
      employmentType: String(formData.get("employmentType") ?? "FULL_TIME"),
      status: String(formData.get("status") ?? "ACTIVE"),
      bioPublic: String(formData.get("bioPublic") ?? ""),
      isFeaturedPublic: formData.get("isFeaturedPublic") === "on",
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please check highlighted faculty fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;
    const existing = await prisma.faculty.findUnique({
      where: { id: input.facultyId },
      include: { staff: { select: { id: true, status: true, deletedAt: true } } },
    });

    if (!existing || existing.staff.deletedAt || existing.instituteId !== ctx.instituteId) {
      return { ok: false, message: "Faculty record not found." };
    }

    if (
      !canAccessBranch(ctx, existing.branchId) ||
      !canAccessBranch(ctx, input.branchId)
    ) {
      return {
        ok: false,
        message: "Forbidden: cross-branch faculty modification denied.",
      };
    }

    await assertActiveBranchInInstitute(ctx.instituteId, input.branchId);

    const subjects = input.subjectsCsv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const isSeparated =
      input.status === "RESIGNED" || input.status === "TERMINATED";

    const revocation = await prisma.$transaction(async (tx) => {
      await assertPhoneAvailableForUserInTx(tx, input.phone, existing.userId);
      await tx.user.update({
        where: { id: existing.userId },
        data: {
          fullName: input.fullName,
          phone: input.phone,
          defaultBranchId: input.branchId,
        },
      });

      await tx.staff.update({
        where: { id: existing.staffId },
        data: {
          branchId: input.branchId,
          designation: input.designation,
          department: input.department || "Academics",
          employmentType: input.employmentType,
          status: input.status,
          phone: input.phone,
          alternatePhone: input.alternatePhone || null,
          address: input.address || null,
        },
      });

      if (existing.staff.status !== input.status) {
        await tx.staffStatusHistory.create({
          data: {
            staffId: existing.staffId,
            previousStatus: existing.staff.status,
            newStatus: input.status,
            reason: "Faculty profile employment status update",
            changedById: ctx.userId,
          },
        });
      }

      await tx.faculty.update({
        where: { id: existing.id },
        data: {
          branchId: input.branchId,
          qualifications: input.qualifications,
          specialization: input.specialization,
          subjects,
          experienceYears: input.experienceYears,
          bioPublic: input.bioPublic || null,
          isFeaturedPublic: input.isFeaturedPublic,
        },
      });

      await tx.facultyBranchAssignment.upsert({
        where: {
          facultyId_branchId: {
            facultyId: existing.id,
            branchId: input.branchId,
          },
        },
        update: { isPrimary: true },
        create: {
          facultyId: existing.id,
          branchId: input.branchId,
          isPrimary: true,
        },
      });

      if (isSeparated) {
        return revokeEmploymentAccessIfSeparatedInTx(tx, {
          userId: existing.userId,
          instituteId: ctx.instituteId,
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
      branchId: input.branchId,
      action: "FACULTY_UPDATED",
      entityType: "Faculty",
      entityId: existing.id,
    });

    revalidatePath(`/erp/faculty/${existing.id}`);
    revalidatePath("/erp/faculty");
    return { ok: true, message: "Faculty profile updated." };
  } catch (err) {
    return { ok: false, message: formatActionError(err, "Update failed.") };
  }
}

export async function assignFacultyBatchAction(
  _prevState: Stage3ActionState,
  formData: FormData
): Promise<Stage3ActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.FACULTY_MANAGE);
    const facultyId = String(formData.get("facultyId") ?? "").trim();
    const batchId = String(formData.get("batchId") ?? "").trim();
    const subject = String(formData.get("subject") ?? "").trim();

    if (!isValidUuid(facultyId) || !isValidUuid(batchId)) {
      return { ok: false, message: "Invalid faculty or batch identifier." };
    }

    const [faculty, batch] = await Promise.all([
      prisma.faculty.findUnique({
        where: { id: facultyId },
        select: {
          id: true,
          instituteId: true,
          branchId: true,
          staff: { select: { deletedAt: true, status: true } },
        },
      }),
      prisma.batch.findUnique({
        where: { id: batchId },
        select: { id: true, instituteId: true, branchId: true, name: true, isActive: true },
      }),
    ]);

    if (
      !faculty ||
      faculty.staff.deletedAt ||
      !batch ||
      !batch.isActive ||
      faculty.instituteId !== ctx.instituteId ||
      batch.instituteId !== ctx.instituteId
    ) {
      return { ok: false, message: "Faculty or batch not found." };
    }

    if (
      faculty.staff.status === "RESIGNED" ||
      faculty.staff.status === "TERMINATED"
    ) {
      return {
        ok: false,
        message: "Cannot assign batches to separated or terminated faculty.",
      };
    }

    if (!canAccessBranch(ctx, faculty.branchId) || !canAccessBranch(ctx, batch.branchId)) {
      return { ok: false, message: "Forbidden: cross-branch batch assignment denied." };
    }

    await prisma.$transaction(async (tx) => {
      await tx.facultyBranchAssignment.upsert({
        where: {
          facultyId_branchId: { facultyId: faculty.id, branchId: batch.branchId },
        },
        update: {},
        create: { facultyId: faculty.id, branchId: batch.branchId, isPrimary: false },
      });

      await tx.facultyBatchAssignment.upsert({
        where: {
          facultyId_batchId: { facultyId: faculty.id, batchId: batch.id },
        },
        update: { subject: subject || null },
        create: {
          facultyId: faculty.id,
          batchId: batch.id,
          subject: subject || null,
        },
      });
    });

    await recordAuditLog({
      ctx,
      branchId: batch.branchId,
      action: "FACULTY_BATCH_ASSIGNED",
      entityType: "Faculty",
      entityId: faculty.id,
      metadata: { batchId: batch.id, batchName: batch.name, subject },
    });

    revalidatePath(`/erp/faculty/${faculty.id}`);
    return { ok: true, message: `Assigned to batch ${batch.name}.` };
  } catch (err) {
    return { ok: false, message: formatActionError(err, "Assignment failed.") };
  }
}
