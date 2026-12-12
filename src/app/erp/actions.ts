"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { requireAuth, requireApiPermission } from "@/lib/auth/session";
import { PERMISSIONS, isGlobalRole } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/audit/logger";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { formatActionError, isDatabaseUnavailableError } from "@/lib/db/status";
import { assertActiveBranchInInstitute } from "@/lib/services/provisioning";
import { validateRoleAssignmentScope } from "@/lib/services/security-policies";
import { isValidUuid } from "@/lib/validations/ids";
import {
  assignUserRoleSchema,
  createAcademicYearSchema,
  createBranchSchema,
} from "@/lib/validations/erp";

export interface ErpActionState {
  ok: boolean;
  message?: string;
}

export async function markNotificationReadAction(notificationId: string) {
  try {
    if (!isValidUuid(notificationId)) {
      return;
    }
    const ctx = await requireAuth();
    await prisma.notification.updateMany({
      where: {
        id: notificationId,
        recipientUserId: ctx.userId,
      },
      data: {
        isRead: true,
        readAt: new Date(),
      },
    });
    revalidatePath("/erp", "layout");
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return;
    }
    throw err;
  }
}

export async function createBranchAction(
  _prevState: ErpActionState,
  formData: FormData
): Promise<ErpActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.BRANCHES_MANAGE);

    const parsed = createBranchSchema.safeParse({
      code: String(formData.get("code") ?? ""),
      name: String(formData.get("name") ?? ""),
      city: String(formData.get("city") ?? ""),
      state: String(formData.get("state") ?? ""),
      address: String(formData.get("address") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      email: String(formData.get("email") ?? ""),
      isHeadquarters: formData.get("isHeadquarters") === "on",
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Invalid branch data.",
      };
    }

    const branch = await prisma.$transaction(async (tx) => {
      const created = await tx.branch.create({
        data: {
          instituteId: ctx.instituteId,
          code: parsed.data.code,
          name: parsed.data.name,
          city: parsed.data.city,
          state: parsed.data.state,
          address: parsed.data.address || null,
          phone: parsed.data.phone || null,
          email: parsed.data.email || null,
          isHeadquarters: parsed.data.isHeadquarters,
        },
      });

      await tx.numberSequence.createMany({
        data: [
          {
            instituteId: ctx.instituteId,
            scopeKey: `EMP:${created.code}`,
            lastValue: 0,
          },
        ],
        skipDuplicates: true,
      });

      return created;
    });

    await recordAuditLog({
      ctx,
      branchId: branch.id,
      action: "BRANCH_CREATED",
      entityType: "Branch",
      entityId: branch.id,
      metadata: { code: branch.code, name: branch.name },
    });

    revalidatePath("/erp/settings");
    revalidatePath("/erp/dashboard");
    return { ok: true, message: `Branch ${branch.code} created.` };
  } catch (err) {
    return { ok: false, message: formatActionError(err, "Failed to create branch.") };
  }
}

export async function createAcademicYearAction(
  _prevState: ErpActionState,
  formData: FormData
): Promise<ErpActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.SETTINGS_MANAGE);

    const parsed = createAcademicYearSchema.safeParse({
      code: String(formData.get("code") ?? ""),
      name: String(formData.get("name") ?? ""),
      startDate: String(formData.get("startDate") ?? ""),
      endDate: String(formData.get("endDate") ?? ""),
      isCurrent: formData.get("isCurrent") === "on",
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Invalid academic year data.",
      };
    }

    const year = await prisma.$transaction(async (tx) => {
      if (parsed.data.isCurrent) {
        await tx.academicYear.updateMany({
          where: { instituteId: ctx.instituteId, isCurrent: true },
          data: { isCurrent: false },
        });
      }
      return tx.academicYear.create({
        data: {
          instituteId: ctx.instituteId,
          code: parsed.data.code,
          name: parsed.data.name,
          startDate: new Date(`${parsed.data.startDate}T00:00:00.000Z`),
          endDate: new Date(`${parsed.data.endDate}T00:00:00.000Z`),
          isCurrent: parsed.data.isCurrent,
        },
      });
    });

    await recordAuditLog({
      ctx,
      action: "ACADEMIC_YEAR_CREATED",
      entityType: "AcademicYear",
      entityId: year.id,
      metadata: { code: year.code, isCurrent: year.isCurrent },
    });

    revalidatePath("/erp/settings");
    revalidatePath("/erp/dashboard");
    return { ok: true, message: `Academic year ${year.code} saved.` };
  } catch (err) {
    return { ok: false, message: formatActionError(err, "Failed to save academic year.") };
  }
}

export async function provisionUserRoleAction(
  _prevState: ErpActionState,
  formData: FormData
): Promise<ErpActionState> {
  let createdAuthUserId: string | null = null;
  try {
    const rawBranchId = String(formData.get("branchId") ?? "").trim();
    const targetBranchId = rawBranchId && rawBranchId !== "GLOBAL" ? rawBranchId : null;

    const ctx = await requireApiPermission(PERMISSIONS.USERS_MANAGE, {
      branchId: targetBranchId,
    });

    const parsed = assignUserRoleSchema.safeParse({
      email: String(formData.get("email") ?? ""),
      fullName: String(formData.get("fullName") ?? ""),
      roleCode: String(formData.get("roleCode") ?? ""),
      branchId: targetBranchId,
      temporaryPassword: String(formData.get("temporaryPassword") ?? ""),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Invalid user role input.",
      };
    }

    const scopeCheck = validateRoleAssignmentScope(
      parsed.data.roleCode,
      parsed.data.branchId
    );
    if (!scopeCheck.ok) {
      return { ok: false, message: scopeCheck.message };
    }

    const effectiveBranchId = isGlobalRole([parsed.data.roleCode])
      ? null
      : (parsed.data.branchId ?? null);

    if (effectiveBranchId) {
      await assertActiveBranchInInstitute(ctx.instituteId, effectiveBranchId);
    }

    // Prevent non-Super Admins from assigning SUPER_ADMIN
    if (parsed.data.roleCode === "SUPER_ADMIN" && !ctx.roles.includes("SUPER_ADMIN")) {
      return {
        ok: false,
        message: "Only Super Admin can assign the SUPER_ADMIN role.",
      };
    }

    const role = await prisma.role.findUnique({
      where: { code: parsed.data.roleCode },
    });

    if (!role) {
      return { ok: false, message: "Selected role not found in database." };
    }

    let dbUser = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: {
        id: true,
        instituteId: true,
        email: true,
        status: true,
      },
    });

    if (dbUser && dbUser.instituteId !== ctx.instituteId) {
      return {
        ok: false,
        message:
          "Unable to assign role: this email is registered to a different institute.",
      };
    }

    if (dbUser && dbUser.status !== "ACTIVE") {
      return {
        ok: false,
        message:
          "Cannot assign roles to an inactive or suspended user account.",
      };
    }

    let authUserIdForNewUser: string | null = null;
    if (!dbUser) {
      if (!parsed.data.temporaryPassword) {
        return {
          ok: false,
          message: "Provide an initial password (min 10 chars) for a new user account.",
        };
      }

      const adminClient = createSupabaseAdminClient();
      const { data: createdAuth, error: authErr } =
        await adminClient.auth.admin.createUser({
          email: parsed.data.email,
          password: parsed.data.temporaryPassword,
          email_confirm: true,
          user_metadata: { full_name: parsed.data.fullName },
        });

      if (authErr || !createdAuth.user) {
        console.error("Supabase admin createUser error:", authErr);
        return {
          ok: false,
          message:
            "Failed to provision Auth user. Verify email uniqueness and Supabase Auth configuration.",
        };
      }
      createdAuthUserId = createdAuth.user.id;
      authUserIdForNewUser = createdAuth.user.id;
    }

    const provisionedUser = await prisma.$transaction(async (tx) => {
      let targetUser = dbUser;
      if (!targetUser) {
        targetUser = await tx.user.create({
          data: {
            authUserId: authUserIdForNewUser!,
            instituteId: ctx.instituteId,
            defaultBranchId: effectiveBranchId,
            email: parsed.data.email,
            fullName: parsed.data.fullName,
            status: "ACTIVE",
          },
          select: {
            id: true,
            instituteId: true,
            email: true,
            status: true,
          },
        });
      }

      const existing = await tx.userRoleAssignment.findFirst({
        where: {
          userId: targetUser.id,
          roleId: role.id,
          instituteId: ctx.instituteId,
          branchId: effectiveBranchId,
        },
      });

      if (!existing) {
        await tx.userRoleAssignment.create({
          data: {
            userId: targetUser.id,
            roleId: role.id,
            instituteId: ctx.instituteId,
            branchId: effectiveBranchId,
            assignedById: ctx.userId,
            isActive: true,
          },
        });
      } else if (!existing.isActive) {
        await tx.userRoleAssignment.update({
          where: { id: existing.id },
          data: { isActive: true },
        });
      }

      return targetUser;
    });

    await recordAuditLog({
      ctx,
      branchId: effectiveBranchId,
      action: "USER_ROLE_ASSIGNED",
      entityType: "User",
      entityId: provisionedUser.id,
      metadata: {
        targetEmail: provisionedUser.email,
        roleCode: role.code,
        branchId: effectiveBranchId,
      },
    });

    revalidatePath("/erp/settings");
    revalidatePath("/erp/dashboard");
    return {
      ok: true,
      message: `Assigned ${role.name} to ${provisionedUser.email}.`,
    };
  } catch (err) {
    if (createdAuthUserId) {
      try {
        const adminClient = createSupabaseAdminClient();
        await adminClient.auth.admin.deleteUser(createdAuthUserId);
      } catch {
        // Best-effort rollback if DB provisioning fails after Auth user creation.
      }
    }
    return { ok: false, message: formatActionError(err, "Failed to assign role.") };
  }
}
