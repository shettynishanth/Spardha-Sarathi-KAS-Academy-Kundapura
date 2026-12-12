import {
  isGlobalRole,
  PERMISSIONS,
  ROLE_DEFINITIONS,
  type PermissionCode,
  type RoleCodeType,
} from "./permissions";

const ROLE_PERMISSION_LOOKUP: Record<RoleCodeType, Set<PermissionCode>> =
  Object.fromEntries(
    ROLE_DEFINITIONS.map((def) => [def.code, new Set(def.permissions)])
  ) as Record<RoleCodeType, Set<PermissionCode>>;

export function isPortalRole(role: RoleCodeType): boolean {
  return role === "STUDENT" || role === "PARENT";
}

export interface AuthContext {
  userId: string;
  authUserId: string;
  email: string;
  fullName: string;
  instituteId: string;
  instituteName: string;
  instituteShortName: string;
  defaultBranchId: string | null;
  roles: RoleCodeType[];
  permissions: PermissionCode[];
  isGlobalScope: boolean;
  allowedBranchIds: string[];
  studentId: string | null;
  staffId: string | null;
  facultyId: string | null;
  guardianId: string | null;
  wardStudentIds: string[];
}

export function hasPermissionInContext(
  ctx: Pick<AuthContext, "permissions" | "roles">,
  permission: PermissionCode
): boolean {
  if (ctx.roles.includes("SUPER_ADMIN")) {
    return true;
  }
  return ctx.permissions.includes(permission);
}

export function hasNonPortalPermission(
  ctx: Pick<AuthContext, "roles" | "permissions">,
  permission: PermissionCode
): boolean {
  if (ctx.roles.includes("SUPER_ADMIN")) {
    return true;
  }
  return ctx.roles.some(
    (role) =>
      !isPortalRole(role) &&
      ROLE_PERMISSION_LOOKUP[role]?.has(permission) &&
      ctx.permissions.includes(permission)
  );
}

export function hasPortalPermission(
  ctx: Pick<AuthContext, "roles" | "permissions">,
  roleCode: "STUDENT" | "PARENT",
  permission: PermissionCode
): boolean {
  return (
    ctx.roles.includes(roleCode) &&
    Boolean(ROLE_PERMISSION_LOOKUP[roleCode]?.has(permission)) &&
    ctx.permissions.includes(permission)
  );
}

export function canAccessBranch(
  ctx: Pick<AuthContext, "isGlobalScope" | "allowedBranchIds" | "roles">,
  branchId: string
): boolean {
  if (ctx.roles.length === 0) {
    return false;
  }
  if (ctx.isGlobalScope || isGlobalRole(ctx.roles)) {
    return true;
  }
  return ctx.allowedBranchIds.includes(branchId);
}

/**
 * Authorizes access to a student's private documents / KYC Vault.
 * Prevents multi-role users (e.g. FACULTY+PARENT or ACCOUNTANT+PARENT) from using
 * portal `documents:view` permissions across all students in their branch.
 */
export function canAccessStudentDocuments(
  ctx: Pick<
    AuthContext,
    | "roles"
    | "permissions"
    | "isGlobalScope"
    | "allowedBranchIds"
    | "studentId"
    | "wardStudentIds"
  >,
  target: { instituteId: string; branchId: string; studentId: string },
  actorInstituteId: string
): boolean {
  if (target.instituteId !== actorInstituteId) {
    return false;
  }
  if (!hasPermissionInContext(ctx, PERMISSIONS.DOCUMENTS_VIEW)) {
    return false;
  }

  if (hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_VIEW)) {
    if (ctx.isGlobalScope || isGlobalRole(ctx.roles)) {
      return true;
    }
    return ctx.allowedBranchIds.includes(target.branchId);
  }

  if (
    hasPortalPermission(ctx, "STUDENT", PERMISSIONS.DOCUMENTS_VIEW) &&
    ctx.studentId === target.studentId
  ) {
    return true;
  }

  if (
    hasPortalPermission(ctx, "PARENT", PERMISSIONS.DOCUMENTS_VIEW) &&
    ctx.wardStudentIds.includes(target.studentId)
  ) {
    return true;
  }

  return false;
}

export interface ScopedRoleAssignmentInput {
  instituteId: string;
  branchId: string | null;
  isActive?: boolean;
  role: {
    code: RoleCodeType;
    permissions: { permission: { code: PermissionCode } }[];
  };
}

/**
 * Filters role assignments strictly to the authenticated user's own institute
 * before resolving roles, permissions, branch IDs, and global-scope status.
 */
export function resolveInstituteRoleAssignments(
  assignments: ScopedRoleAssignmentInput[],
  userInstituteId: string
) {
  const scoped = assignments.filter(
    (a) => a.instituteId === userInstituteId && (a.isActive ?? true)
  );

  const roles = Array.from(new Set(scoped.map((a) => a.role.code)));
  const permissions = Array.from(
    new Set(
      scoped.flatMap((a) => a.role.permissions.map((rp) => rp.permission.code))
    )
  );
  const branchIds = Array.from(
    new Set(scoped.map((a) => a.branchId).filter((id): id is string => Boolean(id)))
  );
  const isGlobalScope =
    isGlobalRole(roles) ||
    scoped.some(
      (a) =>
        a.branchId === null &&
        ["SUPER_ADMIN", "INSTITUTE_ADMIN", "PRINCIPAL"].includes(a.role.code)
    );

  return {
    roles,
    permissions,
    branchIds,
    isGlobalScope,
    hasActiveAssignments: scoped.length > 0,
  };
}

export function canAccessStudentRecord(
  ctx: Pick<
    AuthContext,
    "roles" | "isGlobalScope" | "allowedBranchIds" | "studentId" | "wardStudentIds"
  >,
  target: { instituteId: string; branchId: string; studentId: string },
  actorInstituteId: string
): boolean {
  if (target.instituteId !== actorInstituteId) {
    return false;
  }

  // Staff / Management / Faculty scope
  const hasNonPortalRole = ctx.roles.some(
    (r) => r !== "STUDENT" && r !== "PARENT"
  );
  if (hasNonPortalRole) {
    if (ctx.isGlobalScope) return true;
    return ctx.allowedBranchIds.includes(target.branchId);
  }

  // Student self-scope
  if (ctx.roles.includes("STUDENT") && ctx.studentId === target.studentId) {
    return true;
  }

  // Parent ward-scope
  if (ctx.roles.includes("PARENT") && ctx.wardStudentIds.includes(target.studentId)) {
    return true;
  }

  return false;
}

/**
 * Generates an authoritative server-side Prisma `where` filter for branch-scoped tables.
 * Never trusts client-provided branchId unless the actor has global scope inside their institute.
 */
export function buildBranchScopeFilter(
  ctx: Pick<AuthContext, "instituteId" | "isGlobalScope" | "allowedBranchIds" | "roles">,
  requestedBranchId?: string | null
): { instituteId: string; branchId?: string | { in: string[] } } {
  const normalizedBranchId = requestedBranchId?.trim();
  const validRequestedBranchId =
    normalizedBranchId && normalizedBranchId !== "ALL"
      ? normalizedBranchId
      : null;

  if (ctx.isGlobalScope || isGlobalRole(ctx.roles)) {
    if (validRequestedBranchId) {
      return {
        instituteId: ctx.instituteId,
        branchId: validRequestedBranchId,
      };
    }
    return {
      instituteId: ctx.instituteId,
    };
  }

  if (validRequestedBranchId && ctx.allowedBranchIds.includes(validRequestedBranchId)) {
    return {
      instituteId: ctx.instituteId,
      branchId: validRequestedBranchId,
    };
  }

  return {
    instituteId: ctx.instituteId,
    branchId: { in: ctx.allowedBranchIds },
  };
}
