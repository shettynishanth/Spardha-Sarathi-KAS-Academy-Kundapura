import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { StaffForm } from "@/components/erp/staff/StaffForm";

export default async function NewStaffPage() {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.STAFF_MANAGE);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return <ForbiddenView message={err.message} />;
    }
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  let branches;
  try {
    branches = await prisma.branch.findMany({
      where: ctx.isGlobalScope
        ? { instituteId: ctx.instituteId, isActive: true }
        : {
            instituteId: ctx.instituteId,
            isActive: true,
            id: { in: ctx.allowedBranchIds },
          },
      select: { id: true, code: true, name: true },
      orderBy: [{ isHeadquarters: "desc" }, { name: "asc" }],
    });
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <Link
          href="/erp/staff"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Staff Directory
        </Link>
        <h1 className="mt-2 font-display text-2xl font-bold text-navy-900">
          Register Staff Member
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Creates administrative/support staff profile, assigns branch, and provisions ERP login.
        </p>
      </div>

      <StaffForm mode="create" branches={branches} />
    </div>
  );
}
