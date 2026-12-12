import "server-only";
import { headers } from "next/headers";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { AuthContext } from "@/lib/auth/scope";

interface RecordAuditInput {
  ctx?: Pick<AuthContext, "userId" | "email" | "instituteId" | "roles">;
  instituteId?: string | null;
  branchId?: string | null;
  actorUserId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
}

export async function recordAuditLog(input: RecordAuditInput): Promise<void> {
  try {
    const reqHeaders = await headers();
    const forwardedFor = reqHeaders.get("x-forwarded-for");
    const ipAddress = forwardedFor?.split(",")[0]?.trim() ?? reqHeaders.get("x-real-ip");
    const userAgent = reqHeaders.get("user-agent");

    await prisma.auditLog.create({
      data: {
        instituteId: input.instituteId ?? input.ctx?.instituteId ?? null,
        branchId: input.branchId ?? null,
        actorUserId: input.actorUserId ?? input.ctx?.userId ?? null,
        actorEmail: input.actorEmail ?? input.ctx?.email ?? null,
        actorRole: input.actorRole ?? input.ctx?.roles.join(",") ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        metadata: input.metadata ?? Prisma.JsonNull,
        ipAddress: ipAddress ?? null,
        userAgent: userAgent ? userAgent.slice(0, 250) : null,
      },
    });
  } catch (err) {
    console.error("Failed to record audit log:", err);
  }
}
