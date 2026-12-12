import "server-only";
import type { Prisma } from "@prisma/client";

/**
 * Atomically increments and returns a formatted institute-scoped sequence number
 * using PostgreSQL INSERT ... ON CONFLICT DO UPDATE inside the active transaction,
 * preventing cold-start P2002 race conditions for new branches or new calendar years.
 */
export async function generateNextSequenceCode(
  tx: Prisma.TransactionClient,
  params: {
    instituteId: string;
    scopeKey: string;
    prefix: string;
    padLength?: number;
  }
): Promise<string> {
  const rows = await tx.$queryRaw<{ last_value: number | bigint }[]>`
    INSERT INTO "number_sequences" ("id", "institute_id", "scope_key", "last_value", "updated_at")
    VALUES (gen_random_uuid(), ${params.instituteId}::uuid, ${params.scopeKey}, 1, NOW())
    ON CONFLICT ("institute_id", "scope_key")
    DO UPDATE SET
      "last_value" = "number_sequences"."last_value" + 1,
      "updated_at" = NOW()
    RETURNING "last_value"
  `;

  const rawVal = rows[0]?.last_value;
  const lastValue = typeof rawVal === "bigint" ? Number(rawVal) : rawVal;
  if (typeof lastValue !== "number" || !Number.isFinite(lastValue)) {
    throw new Error("Unable to generate sequence number.");
  }

  const padded = String(lastValue).padStart(params.padLength ?? 4, "0");
  return `${params.prefix}-${padded}`;
}
