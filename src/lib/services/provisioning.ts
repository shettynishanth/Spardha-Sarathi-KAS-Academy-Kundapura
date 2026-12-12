import "server-only";
import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { RoleCodeType } from "@/lib/auth/permissions";
import { DomainError } from "@/lib/db/status";
import { prisma } from "@/lib/db/prisma";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { EMPLOYMENT_ROLE_CODES } from "./security-policies";

export interface ProvisionAccountInput {
  instituteId: string;
  branchId: string | null;
  email: string;
  fullName: string;
  phone?: string | null;
  roleCode: RoleCodeType;
  initialPassword?: string | null;
  assignedById?: string | null;
}

export interface ProvisionedUserResult {
  userId: string;
  createdAuthUserId: string | null;
}

/**
 * Ensures a Supabase Auth account + public User + Role assignment exist.
 * Returns `createdAuthUserId` so callers can roll back newly created Supabase Auth users
 * if the surrounding Prisma transaction fails.
 */
export async function ensureAuthAccountBeforeTx(params: {
  email: string;
  fullName: string;
  expectedInstituteId?: string;
  initialPassword?: string | null;
  existingUserLookup: () => Promise<{
    id: string;
    authUserId: string;
    instituteId?: string;
  } | null>;
}): Promise<{ existingUserId: string | null; newAuthUserId: string | null }> {
  const existing = await params.existingUserLookup();
  if (existing) {
    if (
      params.expectedInstituteId &&
      existing.instituteId &&
      existing.instituteId !== params.expectedInstituteId
    ) {
      throw new DomainError(
        "An account with this email already belongs to another institute."
      );
    }
    return { existingUserId: existing.id, newAuthUserId: null };
  }

  const adminClient = createSupabaseAdminClient();
  const passwordToUse =
    params.initialPassword && params.initialPassword.length >= 10
      ? params.initialPassword
      : `${crypto.randomBytes(18).toString("base64url")}Aa1!`;

  const { data, error } = await adminClient.auth.admin.createUser({
    email: params.email,
    password: passwordToUse,
    email_confirm: true,
    user_metadata: { full_name: params.fullName },
  });

  if (error || !data.user) {
    throw new Error(error?.message ?? "Failed to create Supabase Auth user.");
  }

  return { existingUserId: null, newAuthUserId: data.user.id };
}

export async function rollbackSupabaseAuthUser(authUserId: string | null) {
  if (!authUserId) return;
  try {
    const adminClient = createSupabaseAdminClient();
    await adminClient.auth.admin.deleteUser(authUserId);
  } catch (err) {
    console.error("Failed to rollback Supabase Auth user:", err);
  }
}

export async function upsertUserAndRoleInTx(
  tx: Prisma.TransactionClient,
  input: ProvisionAccountInput & {
    existingUserId: string | null;
    newAuthUserId: string | null;
  }
): Promise<string> {
  const role = await tx.role.findUnique({
    where: { code: input.roleCode },
    select: { id: true },
  });

  if (!role) {
    throw new Error(`System role '${input.roleCode}' is not seeded in database.`);
  }

  let userId = input.existingUserId;
  if (userId) {
    const existingOwner = await tx.user.findUnique({
      where: { id: userId },
      select: { instituteId: true },
    });
    if (!existingOwner || existingOwner.instituteId !== input.instituteId) {
      throw new DomainError(
        "Cannot assign an institute role to a user belonging to a different institute."
      );
    }
  } else {
    if (!input.newAuthUserId) {
      throw new Error("Missing authUserId for new user creation.");
    }
    if (input.phone) {
      const phoneOwner = await tx.user.findUnique({
        where: { phone: input.phone },
        select: { id: true },
      });
      if (phoneOwner) {
        throw new DomainError(
          "This mobile number is already registered to another user login account."
        );
      }
    }
    const createdUser = await tx.user.create({
      data: {
        authUserId: input.newAuthUserId,
        instituteId: input.instituteId,
        defaultBranchId: input.branchId,
        email: input.email,
        phone: input.phone || null,
        fullName: input.fullName,
        status: "ACTIVE",
      },
      select: { id: true },
    });
    userId = createdUser.id;
  }

  const existingAssignment = await tx.userRoleAssignment.findFirst({
    where: {
      userId,
      roleId: role.id,
      instituteId: input.instituteId,
      branchId: input.branchId,
    },
    select: { id: true, isActive: true },
  });

  if (!existingAssignment) {
    await tx.userRoleAssignment.create({
      data: {
        userId,
        roleId: role.id,
        instituteId: input.instituteId,
        branchId: input.branchId,
        assignedById: input.assignedById ?? null,
        isActive: true,
      },
    });
  } else if (!existingAssignment.isActive) {
    await tx.userRoleAssignment.update({
      where: { id: existingAssignment.id },
      data: { isActive: true },
    });
  }

  return userId;
}

export async function assertPhoneAvailableForUserInTx(
  tx: Prisma.TransactionClient,
  phone: string | null | undefined,
  excludeUserId?: string
) {
  const normalized = phone?.trim();
  if (!normalized) return;
  const conflict = await tx.user.findFirst({
    where: {
      phone: normalized,
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
    },
    select: { id: true },
  });
  if (conflict) {
    throw new DomainError(
      "This mobile number is already registered to another user login account."
    );
  }
}

export async function assertActiveBranchInInstitute(
  instituteId: string,
  branchId: string
): Promise<{ id: string; code: string }> {
  const branch = await prisma.branch.findFirst({
    where: { id: branchId, instituteId, isActive: true },
    select: { id: true, code: true },
  });
  if (!branch) {
    throw new DomainError("Selected branch is invalid, inactive, or outside your institute.");
  }
  return branch;
}

export async function assertAcademicReferencesInInstitute(params: {
  instituteId: string;
  branchId: string;
  academicYearId?: string | null;
  courseId?: string | null;
  batchId?: string | null;
}) {
  if (params.academicYearId) {
    const year = await prisma.academicYear.findFirst({
      where: {
        id: params.academicYearId,
        instituteId: params.instituteId,
        isActive: true,
      },
      select: { id: true },
    });
    if (!year) {
      throw new DomainError(
        "Selected academic year is invalid, inactive, or outside your institute."
      );
    }
  }

  if (params.courseId) {
    const course = await prisma.course.findFirst({
      where: {
        id: params.courseId,
        instituteId: params.instituteId,
        isActive: true,
      },
      select: { id: true },
    });
    if (!course) {
      throw new DomainError(
        "Selected course is invalid, inactive, or outside your institute."
      );
    }
  }

  if (params.batchId) {
    const batch = await prisma.batch.findFirst({
      where: {
        id: params.batchId,
        instituteId: params.instituteId,
        branchId: params.branchId,
        isActive: true,
      },
      select: { id: true, courseId: true },
    });
    if (!batch) {
      throw new DomainError(
        "Selected batch is invalid, inactive, or does not belong to the chosen branch."
      );
    }
    if (params.courseId && batch.courseId !== params.courseId) {
      throw new DomainError("Selected batch does not belong to the chosen course.");
    }
  }
}

export async function revokeRolesAndSuspendIfOrphanedInTx(
  tx: Prisma.TransactionClient,
  params: {
    userId: string;
    instituteId: string;
    roleCodesToRevoke: RoleCodeType[];
    isActorSuperAdmin: boolean;
  }
): Promise<{ userSuspended: boolean; authUserId: string | null }> {
  const isSuperAdminTarget = await tx.userRoleAssignment.findFirst({
    where: {
      userId: params.userId,
      instituteId: params.instituteId,
      isActive: true,
      role: { code: "SUPER_ADMIN" },
    },
    select: { id: true },
  });

  if (isSuperAdminTarget && !params.isActorSuperAdmin) {
    throw new DomainError(
      "Forbidden: only a Super Admin can suspend or terminate a Super Admin account."
    );
  }

  const targetRoles = params.isActorSuperAdmin
    ? params.roleCodesToRevoke
    : params.roleCodesToRevoke.filter((r) => r !== "SUPER_ADMIN");

  if (targetRoles.length > 0) {
    await tx.userRoleAssignment.updateMany({
      where: {
        userId: params.userId,
        instituteId: params.instituteId,
        isActive: true,
        role: { code: { in: targetRoles } },
      },
      data: { isActive: false },
    });
  }

  const remainingActive = await tx.userRoleAssignment.count({
    where: {
      userId: params.userId,
      instituteId: params.instituteId,
      isActive: true,
    },
  });

  if (remainingActive === 0) {
    const updatedUser = await tx.user.update({
      where: { id: params.userId },
      data: { status: "SUSPENDED" },
      select: { authUserId: true },
    });
    return { userSuspended: true, authUserId: updatedUser.authUserId };
  }

  return { userSuspended: false, authUserId: null };
}

export async function revokeEmploymentAccessIfSeparatedInTx(
  tx: Prisma.TransactionClient,
  params: {
    userId: string;
    instituteId: string;
    isActorSuperAdmin: boolean;
  }
) {
  return revokeRolesAndSuspendIfOrphanedInTx(tx, {
    userId: params.userId,
    instituteId: params.instituteId,
    roleCodesToRevoke: EMPLOYMENT_ROLE_CODES,
    isActorSuperAdmin: params.isActorSuperAdmin,
  });
}

export async function suspendSupabaseAuthUser(authUserId: string | null) {
  if (!authUserId) return;
  try {
    const adminClient = createSupabaseAdminClient();
    await adminClient.auth.admin.updateUserById(authUserId, {
      ban_duration: "876000h",
    });
  } catch (err) {
    console.error("Failed to suspend Supabase Auth user:", err);
  }
}
