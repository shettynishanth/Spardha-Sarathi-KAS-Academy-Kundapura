"use server";

import { revalidatePath } from "next/cache";
import type { StaffType } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS, type RoleCodeType } from "@/lib/auth/permissions";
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
import {
  staffRegistrationSchema,
  staffUpdateSchema,
} from "@/lib/validations/stage3";
import type { Stage3ActionState } from "@/app/erp/students/actions";

function mapStaffTypeToDefaultRole(staffType: StaffType): RoleCodeType {
  switch (staffType) {
    case "ACCOUNTS":
      return "ACCOUNTANT";
    case "COUNSELOR":
      return "ADMISSION_STAFF";
    case "MANAGEMENT":
      return "BRANCH_MANAGER";
    case "FACULTY":
      return "FACULTY";
    default:
      return "ADMISSION_STAFF";
  }
}

export async function registerStaffAction(
  _prevState: Stage3ActionState,
  formData: FormData
): Promise<Stage3ActionState> {
  let createdAuthId: string | null = null;

  try {
    const rawBranchId = String(formData.get("branchId") ?? "").trim();
    const ctx = await requireApiPermission(PERMISSIONS.STAFF_MANAGE, {
      branchId: rawBranchId || null,
    });

    const parsed = staffRegistrationSchema.safeParse({
      employeeCode: String(formData.get("employeeCode") ?? ""),
      fullName: String(formData.get("fullName") ?? ""),
      email: String(formData.get("email") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      alternatePhone: String(formData.get("alternatePhone") ?? ""),
      address: String(formData.get("address") ?? ""),
      staffType: String(formData.get("staffType") ?? "ADMIN"),
      department: String(formData.get("department") ?? ""),
      designation: String(formData.get("designation") ?? ""),
      joiningDate: String(formData.get("joiningDate") ?? ""),
      branchId: rawBranchId,
      employmentType: String(formData.get("employmentType") ?? "FULL_TIME"),
      status: String(formData.get("status") ?? "ACTIVE"),
      initialPassword: String(formData.get("initialPassword") ?? ""),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted staff form fields.",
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
        message: "A staff profile with this email already exists.",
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
        roleCode: mapStaffTypeToDefaultRole(input.staffType),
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
          staffType: input.staffType,
          designation: input.designation,
          department: input.department,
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
          reason: "Initial staff onboarding",
          changedById: ctx.userId,
        },
      });

      return staff;
    });

    await recordAuditLog({
      ctx,
      branchId: input.branchId,
      action: "STAFF_REGISTERED",
      entityType: "Staff",
      entityId: created.id,
      metadata: {
        employeeCode: created.employeeCode,
        staffType: input.staffType,
      },
    });

    revalidatePath("/erp/staff");
    revalidatePath("/erp/dashboard");

    return {
      ok: true,
      createdId: created.id,
      message: `Staff member registered (${created.employeeCode}).`,
    };
  } catch (err) {
    await rollbackSupabaseAuthUser(createdAuthId);
    return {
      ok: false,
      message: formatActionError(err, "Failed to register staff."),
    };
  }
}

export async function updateStaffAction(
  _prevState: Stage3ActionState,
  formData: FormData
): Promise<Stage3ActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.STAFF_MANAGE);
    const parsed = staffUpdateSchema.safeParse({
      staffId: String(formData.get("staffId") ?? ""),
      fullName: String(formData.get("fullName") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      alternatePhone: String(formData.get("alternatePhone") ?? ""),
      address: String(formData.get("address") ?? ""),
      staffType: String(formData.get("staffType") ?? "ADMIN"),
      department: String(formData.get("department") ?? ""),
      designation: String(formData.get("designation") ?? ""),
      branchId: String(formData.get("branchId") ?? ""),
      employmentType: String(formData.get("employmentType") ?? "FULL_TIME"),
      status: String(formData.get("status") ?? "ACTIVE"),
      statusReason: String(formData.get("statusReason") ?? ""),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please check highlighted staff fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;
    const existing = await prisma.staff.findUnique({
      where: { id: input.staffId },
      select: {
        id: true,
        userId: true,
        instituteId: true,
        branchId: true,
        status: true,
        deletedAt: true,
      },
    });

    if (!existing || existing.deletedAt || existing.instituteId !== ctx.instituteId) {
      return { ok: false, message: "Staff record not found." };
    }

    if (
      !canAccessBranch(ctx, existing.branchId) ||
      !canAccessBranch(ctx, input.branchId)
    ) {
      return {
        ok: false,
        message: "Forbidden: cross-branch staff modification denied.",
      };
    }

    await assertActiveBranchInInstitute(ctx.instituteId, input.branchId);

    const statusChanged = existing.status !== input.status;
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
        where: { id: existing.id },
        data: {
          branchId: input.branchId,
          staffType: input.staffType,
          department: input.department,
          designation: input.designation,
          employmentType: input.employmentType,
          status: input.status,
          phone: input.phone,
          alternatePhone: input.alternatePhone || null,
          address: input.address || null,
        },
      });

      if (statusChanged) {
        await tx.staffStatusHistory.create({
          data: {
            staffId: existing.id,
            previousStatus: existing.status,
            newStatus: input.status,
            reason: input.statusReason || "Status updated by administrator",
            changedById: ctx.userId,
          },
        });
      }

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
      action: statusChanged ? "STAFF_STATUS_CHANGED" : "STAFF_UPDATED",
      entityType: "Staff",
      entityId: existing.id,
      metadata: statusChanged
        ? { previousStatus: existing.status, newStatus: input.status }
        : undefined,
    });

    revalidatePath(`/erp/staff/${existing.id}`);
    revalidatePath("/erp/staff");
    revalidatePath("/erp/dashboard");

    return { ok: true, message: "Staff profile updated." };
  } catch (err) {
    return { ok: false, message: formatActionError(err, "Update failed.") };
  }
}
