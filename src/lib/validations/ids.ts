import type { EmploymentStatus, StaffType } from "@prisma/client";

export const NIL_UUID = "00000000-0000-0000-0000-000000000000";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

/**
 * Sanitizes an optional query-string identifier for SSR directory filters.
 * Returns `undefined` for empty / `"ALL"` so no filter is applied, the trimmed UUID when valid,
 * or `NIL_UUID` when non-empty and malformed so Prisma queries fail closed without throwing P2023.
 */
export function sanitizeUuidFilter(
  value: string | null | undefined
): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed === "ALL") {
    return undefined;
  }
  return UUID_REGEX.test(trimmed) ? trimmed : NIL_UUID;
}

export function validateOptionalUuidParam(
  value: string | null | undefined,
  label = "identifier"
): { ok: true; value: string | undefined } | { ok: false; message: string } {
  const trimmed = value?.trim();
  if (!trimmed || trimmed === "ALL") {
    return { ok: true, value: undefined };
  }
  if (!UUID_REGEX.test(trimmed)) {
    return { ok: false, message: `Invalid ${label}.` };
  }
  return { ok: true, value: trimmed };
}

export const VALID_EMPLOYMENT_STATUSES = new Set<EmploymentStatus>([
  "ACTIVE",
  "ON_LEAVE",
  "RESIGNED",
  "TERMINATED",
]);

export function parseEmploymentStatusFilter(
  value: string | null | undefined
): EmploymentStatus | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed === "ALL") return undefined;
  return VALID_EMPLOYMENT_STATUSES.has(trimmed as EmploymentStatus)
    ? (trimmed as EmploymentStatus)
    : undefined;
}

export const VALID_STAFF_TYPES = new Set<StaffType>([
  "ADMIN",
  "COUNSELOR",
  "ACCOUNTS",
  "MANAGEMENT",
  "FACULTY",
]);

export function parseStaffTypeFilter(
  value: string | null | undefined
): StaffType | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed === "ALL") return undefined;
  return VALID_STAFF_TYPES.has(trimmed as StaffType)
    ? (trimmed as StaffType)
    : undefined;
}
