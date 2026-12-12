import "server-only";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import {
  isDatabaseConfigured,
  isDatabaseUnavailableError,
} from "@/lib/db/status";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PermissionCode, RoleCodeType } from "./permissions";
import {
  canAccessBranch,
  hasPermissionInContext,
  isPortalRole,
  resolveInstituteRoleAssignments,
  type AuthContext,
} from "./scope";

export class AuthorizationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = "AuthorizationError";
    this.statusCode = statusCode;
  }
}

export type SessionResolution =
  | { status: "unauthenticated" }
  | { status: "database_unavailable"; email?: string }
  | { status: "suspended"; email: string }
  | { status: "unprovisioned"; authUserId: string; email: string }
  | { status: "authenticated"; context: AuthContext };

export async function resolveAuthSession(): Promise<SessionResolution> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return { status: "unauthenticated" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user: authUser },
    error,
  } = await supabase.auth.getUser();

  if (error || !authUser) {
    return { status: "unauthenticated" };
  }

  if (!isDatabaseConfigured()) {
    return { status: "database_unavailable", email: authUser.email ?? "" };
  }

  let dbUser;
  try {
    dbUser = await prisma.user.findUnique({
    where: { authUserId: authUser.id },
    include: {
      institute: {
        select: { id: true, name: true, shortName: true, isActive: true },
      },
      roleAssignments: {
        where: { isActive: true },
        include: {
          role: {
            include: {
              permissions: {
                include: {
                  permission: {
                    select: { code: true },
                  },
                },
              },
            },
          },
        },
      },
      studentProfile: {
        select: {
          id: true,
          instituteId: true,
          branchId: true,
          academicStatus: true,
          deletedAt: true,
        },
      },
      staffProfile: {
        select: {
          id: true,
          instituteId: true,
          branchId: true,
          status: true,
          deletedAt: true,
          facultyProfile: { select: { id: true, instituteId: true } },
        },
      },
      guardianProfile: {
        select: {
          id: true,
          instituteId: true,
          students: {
            where: { student: { deletedAt: null } },
            select: {
              studentId: true,
              student: { select: { instituteId: true } },
            },
          },
        },
      },
    },
  });
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return { status: "database_unavailable", email: authUser.email ?? "" };
    }
    throw err;
  }

  if (!dbUser) {
    return {
      status: "unprovisioned",
      authUserId: authUser.id,
      email: authUser.email ?? "",
    };
  }

  if (dbUser.status !== "ACTIVE" || !dbUser.institute.isActive) {
    return { status: "suspended", email: dbUser.email };
  }

  // Strictly scope role assignments, permissions, and branches to the user's own institute
  const resolved = resolveInstituteRoleAssignments(
    dbUser.roleAssignments.map((a) => ({
      instituteId: a.instituteId,
      branchId: a.branchId,
      isActive: a.isActive,
      role: {
        code: a.role.code as RoleCodeType,
        permissions: a.role.permissions.map((rp) => ({
          permission: { code: rp.permission.code as PermissionCode },
        })),
      },
    })),
    dbUser.institute.id
  );

  if (!resolved.hasActiveAssignments) {
    return { status: "suspended", email: dbUser.email };
  }

  const branchIdsFromRoles = [...resolved.branchIds];
  const hasNonPortalRole = resolved.roles.some((r) => !isPortalRole(r));

  const activeStaffProfile =
    dbUser.staffProfile &&
    !dbUser.staffProfile.deletedAt &&
    dbUser.staffProfile.instituteId === dbUser.institute.id &&
    dbUser.staffProfile.status !== "RESIGNED" &&
    dbUser.staffProfile.status !== "TERMINATED"
      ? dbUser.staffProfile
      : null;

  const activeStudentProfile =
    dbUser.studentProfile &&
    !dbUser.studentProfile.deletedAt &&
    dbUser.studentProfile.instituteId === dbUser.institute.id &&
    dbUser.studentProfile.academicStatus !== "SUSPENDED"
      ? dbUser.studentProfile
      : null;

  const activeGuardianProfile =
    dbUser.guardianProfile &&
    dbUser.guardianProfile.instituteId === dbUser.institute.id
      ? dbUser.guardianProfile
      : null;

  if (
    hasNonPortalRole &&
    dbUser.defaultBranchId &&
    !branchIdsFromRoles.includes(dbUser.defaultBranchId)
  ) {
    branchIdsFromRoles.push(dbUser.defaultBranchId);
  }
  if (
    activeStaffProfile?.branchId &&
    !branchIdsFromRoles.includes(activeStaffProfile.branchId)
  ) {
    branchIdsFromRoles.push(activeStaffProfile.branchId);
  }
  if (
    activeStudentProfile?.branchId &&
    !branchIdsFromRoles.includes(activeStudentProfile.branchId)
  ) {
    branchIdsFromRoles.push(activeStudentProfile.branchId);
  }

  return {
    status: "authenticated",
    context: {
      userId: dbUser.id,
      authUserId: dbUser.authUserId,
      email: dbUser.email,
      fullName: dbUser.fullName,
      instituteId: dbUser.institute.id,
      instituteName: dbUser.institute.name,
      instituteShortName: dbUser.institute.shortName,
      defaultBranchId: dbUser.defaultBranchId,
      roles: resolved.roles,
      permissions: resolved.permissions,
      isGlobalScope: resolved.isGlobalScope,
      allowedBranchIds: branchIdsFromRoles,
      studentId: activeStudentProfile?.id ?? null,
      staffId: activeStaffProfile?.id ?? null,
      facultyId:
        activeStaffProfile?.facultyProfile?.instituteId === dbUser.institute.id
          ? activeStaffProfile.facultyProfile.id
          : null,
      guardianId: activeGuardianProfile?.id ?? null,
      wardStudentIds:
        activeGuardianProfile?.students
          .filter((g) => g.student.instituteId === dbUser.institute.id)
          .map((g) => g.studentId) ?? [],
    },
  };
}

export async function requireAuth(): Promise<AuthContext> {
  const session = await resolveAuthSession();
  if (session.status === "unauthenticated") {
    redirect("/login");
  }
  if (session.status === "database_unavailable") {
    redirect("/login?error=database_unavailable");
  }
  if (session.status === "suspended") {
    redirect("/login?error=account_suspended");
  }
  if (session.status === "unprovisioned") {
    redirect("/login?error=account_unprovisioned");
  }
  return session.context;
}

export async function requirePermission(
  permission: PermissionCode,
  options?: { branchId?: string | null }
): Promise<AuthContext> {
  const ctx = await requireAuth();

  if (!hasPermissionInContext(ctx, permission)) {
    throw new AuthorizationError(
      `Forbidden: missing required permission '${permission}'.`,
      403
    );
  }

  if (options?.branchId && !canAccessBranch(ctx, options.branchId)) {
    throw new AuthorizationError(
      "Forbidden: you do not have access to this branch.",
      403
    );
  }

  return ctx;
}

export async function requireApiPermission(
  permission: PermissionCode,
  options?: { branchId?: string | null }
): Promise<AuthContext> {
  const session = await resolveAuthSession();
  if (session.status === "database_unavailable") {
    throw new AuthorizationError("Database connection is unavailable.", 503);
  }
  if (session.status !== "authenticated") {
    throw new AuthorizationError("Unauthorized: authentication required.", 401);
  }

  const ctx = session.context;
  if (!hasPermissionInContext(ctx, permission)) {
    throw new AuthorizationError(
      `Forbidden: missing required permission '${permission}'.`,
      403
    );
  }

  if (options?.branchId && !canAccessBranch(ctx, options.branchId)) {
    throw new AuthorizationError(
      "Forbidden: you do not have access to this branch.",
      403
    );
  }

  return ctx;
}
