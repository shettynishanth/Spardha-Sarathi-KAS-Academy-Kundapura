import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { FacultyForm } from "@/components/erp/faculty/FacultyForm";

export default async function NewFacultyPage() {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.FACULTY_MANAGE);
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
          href="/erp/faculty"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Faculty Directory
        </Link>
        <h1 className="mt-2 font-display text-2xl font-bold text-navy-900">
          Register Faculty Member
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Creates Staff &amp; Faculty profile, assigns primary branch, and provisions Faculty Portal login.
        </p>
      </div>

      <FacultyForm mode="create" branches={branches} />
    </div>
  );
}
