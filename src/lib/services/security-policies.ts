import { isGlobalRole, type RoleCodeType } from "@/lib/auth/permissions";
import type { AuthContext } from "@/lib/auth/scope";

export const EMPLOYMENT_ROLE_CODES: RoleCodeType[] = [
  "INSTITUTE_ADMIN",
  "PRINCIPAL",
  "BRANCH_MANAGER",
  "ACCOUNTANT",
  "ADMISSION_STAFF",
  "FACULTY",
];

export interface GuardianWardBranchRef {
  branchId: string;
  deletedAt: Date | null;
}

export interface GuardianUpsertCheckResult {
  allowed: boolean;
  preserveExistingDetails: boolean;
  reason?: string;
}

/**
 * Prevents cross-branch guardian profile overwrites and Parent Portal userId hijacking
 * during `instituteId_phone` guardian upserts.
 */
export function evaluateGuardianUpsertSafety(params: {
  existingGuardian: {
    id: string;
    userId: string | null;
    wards: GuardianWardBranchRef[];
  } | null;
  actor: Pick<AuthContext, "isGlobalScope" | "allowedBranchIds">;
  createParentPortalAccount: boolean;
  candidateParentUserId: string | null;
}): GuardianUpsertCheckResult {
  const { existingGuardian, actor, createParentPortalAccount, candidateParentUserId } =
    params;

  if (!existingGuardian) {
    return { allowed: true, preserveExistingDetails: false };
  }

  // Never allow replacing an already-linked guardian portal account with a different user
  if (
    existingGuardian.userId &&
    createParentPortalAccount &&
    candidateParentUserId !== existingGuardian.userId
  ) {
    return {
      allowed: false,
      preserveExistingDetails: true,
      reason:
        "This guardian phone is already linked to an existing Parent Portal account. Portal login ownership cannot be overwritten.",
    };
  }

  const hasCrossBranchActiveWard = existingGuardian.wards.some(
    (w) => !w.deletedAt && !actor.allowedBranchIds.includes(w.branchId)
  );

  if (!actor.isGlobalScope && hasCrossBranchActiveWard) {
    if (createParentPortalAccount && !existingGuardian.userId) {
      return {
        allowed: false,
        preserveExistingDetails: true,
        reason:
          "This guardian is linked to a ward in another branch. Only an Institute Administrator can enable Parent Portal access across branches.",
      };
    }

    // Allow linking sibling without modifying existing guardian profile metadata across branches
    return {
      allowed: true,
      preserveExistingDetails: true,
    };
  }

  return { allowed: true, preserveExistingDetails: false };
}

/**
 * Resolves a safe origin for Supabase password recovery redirects without trusting
 * unvalidated Host / X-Forwarded-Proto headers in production.
 */
export function resolveSafeRecoveryOrigin(params: {
  configuredAppUrl?: string | null;
  requestHost?: string | null;
  nodeEnv?: string;
}): string | null {
  const configured = params.configuredAppUrl?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
    } catch {
      return null;
    }
  }

  if (params.nodeEnv !== "production") {
    const rawHost = params.requestHost?.split(",")[0]?.trim() ?? "";
    if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawHost)) {
      return `http://${rawHost}`;
    }
  }

  return null;
}

/**
 * Verifies same-origin for state-changing authenticated API requests (CSRF mitigation).
 * Allows matching `Origin` or `Referer` against `Host` / `X-Forwarded-Host` / `NEXT_PUBLIC_APP_URL`.
 */
export function isSameOriginPostRequest(params: {
  originHeader?: string | null;
  refererHeader?: string | null;
  hostHeader?: string | null;
  forwardedHostHeader?: string | null;
  configuredAppUrl?: string | null;
}): boolean {
  const sourceHeader = params.originHeader?.trim() || params.refererHeader?.trim();
  if (!sourceHeader) {
    // Same-origin non-browser or strict privacy contexts may omit Origin/Referer;
    // when present (all modern browser cross-site POSTs send Origin), enforce strict match.
    return !params.originHeader && !params.refererHeader;
  }

  let sourceHost: string;
  try {
    sourceHost = new URL(sourceHeader).host.toLowerCase();
  } catch {
    return false;
  }

  const allowedHosts = new Set<string>();
  for (const h of [params.hostHeader, params.forwardedHostHeader]) {
    const first = h?.split(",")[0]?.trim().toLowerCase();
    if (first) allowedHosts.add(first);
  }
  if (params.configuredAppUrl) {
    try {
      allowedHosts.add(new URL(params.configuredAppUrl).host.toLowerCase());
    } catch {
      // Ignore invalid configured URL
    }
  }

  return allowedHosts.size > 0 && allowedHosts.has(sourceHost);
}

/**
 * Strips directory traversal segments and control characters from display filenames.
 */
export function sanitizeDisplayFileName(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? "document";
  const cleaned = base
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/\.\.+/g, ".")
    .trim();
  return (cleaned || "document").slice(0, 160);
}

/**
 * Verifies a persisted private storage path belongs strictly to the expected institute
 * and contains no path traversal sequences before issuing a signed download URL.
 */
export function isSafeInstituteStoragePath(
  storagePath: string,
  instituteId: string
): boolean {
  if (!storagePath || storagePath.includes("..") || storagePath.includes("\\")) {
    return false;
  }
  return storagePath.startsWith(`institutes/${instituteId}/`);
}

/**
 * Ensures role assignments keep global roles institute-wide (branchId === null)
 * and branch-scoped roles bound to an explicit branch (preventing nullable-branch bypasses).
 */
export function validateRoleAssignmentScope(
  roleCode: RoleCodeType,
  branchId: string | null | undefined
): { ok: true } | { ok: false; message: string } {
  const isGlobal = isGlobalRole([roleCode]);
  if (isGlobal && branchId) {
    return {
      ok: false,
      message:
        "Global roles (Super Admin, Institute Admin, Principal) must use Institute-Wide scope.",
    };
  }
  if (!isGlobal && !branchId) {
    return {
      ok: false,
      message: "Select a specific branch when assigning a branch-scoped or portal role.",
    };
  }
  return { ok: true };
}
