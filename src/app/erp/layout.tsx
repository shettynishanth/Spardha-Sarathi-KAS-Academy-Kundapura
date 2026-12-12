import { Suspense } from "react";
import { requireAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { ErpShell } from "@/components/erp/ErpShell";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";

export const dynamic = "force-dynamic";

export default async function ErpLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireAuth();

  let branches: {
    id: string;
    code: string;
    name: string;
    isHeadquarters: boolean;
  }[] = [];
  let notifications: {
    id: string;
    title: string;
    body: string;
    category: string;
    isRead: boolean;
    createdAt: Date;
  }[] = [];

  try {
    [branches, notifications] = await Promise.all([
      prisma.branch.findMany({
        where: ctx.isGlobalScope
          ? { instituteId: ctx.instituteId, isActive: true }
          : {
              instituteId: ctx.instituteId,
              isActive: true,
              id: { in: ctx.allowedBranchIds },
            },
        select: {
          id: true,
          code: true,
          name: true,
          isHeadquarters: true,
        },
        orderBy: [{ isHeadquarters: "desc" }, { name: "asc" }],
      }),
      prisma.notification.findMany({
        where: { recipientUserId: ctx.userId },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          title: true,
          body: true,
          category: true,
          isRead: true,
          createdAt: true,
        },
      }),
    ]);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return (
        <div className="min-h-screen bg-slate-50 p-6">
          <DatabaseUnavailableView />
        </div>
      );
    }
    throw err;
  }

  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <ErpShell
        user={{
          fullName: ctx.fullName,
          email: ctx.email,
          roles: ctx.roles,
          permissions: ctx.permissions,
          instituteShortName: ctx.instituteShortName,
          isGlobalScope: ctx.isGlobalScope,
        }}
        branches={branches}
        notifications={notifications.map((n) => ({
          ...n,
          createdAt: n.createdAt.toISOString(),
        }))}
      >
        {children}
      </ErpShell>
    </Suspense>
  );
}
