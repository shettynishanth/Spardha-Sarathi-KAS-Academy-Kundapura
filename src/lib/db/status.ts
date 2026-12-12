const PLACEHOLDER_TOKENS = [
  "[db_password]",
  "[your_db_password]",
  "[your-password]",
  "[project_ref]",
  "your_session_pooler_host",
  "your_pooler_host",
  "region_pooler_host",
  "your-supabase-",
  "your_supabase_",
  "your_publishable_",
  "your_rotated_",
  "replace_with_",
  "change_me",
  "<db_password>",
  "<password>",
  "<region_pooler_host>",
  "<project_ref>",
];

export function hasPlaceholderValue(value: string | undefined): boolean {
  const trimmed = value?.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return PLACEHOLDER_TOKENS.some((token) => lower.includes(token));
}

export type EnvValidationStatus = "SET" | "PLACEHOLDER" | "INVALID" | "MISSING";

export function validateDatabaseUrl(
  rawUrl: string | undefined,
  varName = "DATABASE_URL"
): { valid: boolean; status: EnvValidationStatus; diagnostic?: string } {
  const url = rawUrl?.trim();
  if (!url) {
    return {
      valid: false,
      status: "MISSING",
      diagnostic: `${varName} is not set in environment variables.`,
    };
  }

  if (hasPlaceholderValue(url)) {
    return {
      valid: false,
      status: "PLACEHOLDER",
      diagnostic: `${varName} contains an unreplaced placeholder (such as YOUR_SESSION_POOLER_HOST or [DB_PASSWORD]). Copy the exact Session Pooler URI from Supabase Dashboard -> Connect into .env.`,
    };
  }

  try {
    const parsed = new URL(url);
    const isPostgres =
      parsed.protocol === "postgresql:" || parsed.protocol === "postgres:";
    if (!isPostgres || !parsed.hostname) {
      return {
        valid: false,
        status: "INVALID",
        diagnostic: `${varName} must be a valid postgresql:// connection URI with a valid hostname.`,
      };
    }

    const hostLower = parsed.hostname.toLowerCase();
    if (
      hostLower.startsWith("your_") ||
      hostLower.startsWith("your-") ||
      hostLower.includes("placeholder")
    ) {
      return {
        valid: false,
        status: "PLACEHOLDER",
        diagnostic: `${varName} uses a placeholder hostname. Replace it with your actual Supabase host from Supabase Dashboard -> Connect.`,
      };
    }
  } catch {
    return {
      valid: false,
      status: "INVALID",
      diagnostic: `${varName} could not be parsed as a valid PostgreSQL connection URI.`,
    };
  }

  return { valid: true, status: "SET" };
}

export function isDatabaseConfigured(): boolean {
  return validateDatabaseUrl(process.env.DATABASE_URL, "DATABASE_URL").valid;
}

const DB_UNAVAILABLE_CODES = new Set([
  "P1000",
  "P1001",
  "P1002",
  "P1003",
  "P1008",
  "P1017",
  "P2021",
  "P2022",
]);

export function isDatabaseUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { name?: string; code?: string; message?: string };

  if (record.name === "PrismaClientInitializationError") {
    return true;
  }
  if (record.code && DB_UNAVAILABLE_CODES.has(record.code)) {
    return true;
  }
  const msg = (record.message ?? "").toLowerCase();
  return (
    msg.includes("can't reach database server") ||
    msg.includes("environment variable not found: database_url") ||
    (msg.includes("the table") && msg.includes("does not exist")) ||
    msg.includes("econnrefused") ||
    msg.includes("etimedout") ||
    msg.includes("enotfound") ||
    msg.includes("getaddrinfo") ||
    msg.includes("tenant or user not found") ||
    msg.includes("password authentication failed") ||
    msg.includes("server closed the connection unexpectedly") ||
    msg.includes("timeout expired")
  );
}

export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainError";
  }
}

function sanitizeKnownPrismaError(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const code = (err as { code?: unknown }).code;
  if (code === "P2002") {
    return "A record with conflicting unique details (such as email, phone, or employee/admission code) already exists.";
  }
  if (code === "P2003" || code === "P2023") {
    return "Invalid reference or identifier supplied.";
  }
  if (code === "P2025") {
    return "The requested record could not be found.";
  }
  return null;
}

export function formatActionError(
  err: unknown,
  fallbackMessage: string
): string {
  if (!isDatabaseConfigured() || isDatabaseUnavailableError(err)) {
    return "Database is not connected or migrations have not been applied yet. Configure DATABASE_URL and run Prisma migrations to persist records.";
  }
  if (
    err instanceof DomainError ||
    (err instanceof Error && err.name === "AuthorizationError")
  ) {
    return err.message;
  }
  const knownPrismaMsg = sanitizeKnownPrismaError(err);
  if (knownPrismaMsg) {
    return knownPrismaMsg;
  }
  console.error("Sanitized action error:", err);
  return fallbackMessage;
}
