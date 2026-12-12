import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { hasNonPortalPermission } from "@/lib/auth/scope";
import { isValidUuid } from "@/lib/validations/ids";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { BatchForm } from "@/components/erp/batches/BatchForm";

export default async function NewBatchPage({
  searchParams,
}: {
  searchParams: Promise<{ courseId?: string }>;
}) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.BATCHES_MANAGE);
    if (!hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_MANAGE)) {
      throw new AuthorizationError(
        "Forbidden: missing non-portal batch management permission.",
        403
      );
    }
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return <ForbiddenView message={err.message} />;
    }
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  const sp = await searchParams;
  const defaultCourseId = isValidUuid(sp.courseId) ? sp.courseId : undefined;

  let branches;
  let courses;
  let academicYears;
  try {
    [branches, courses, academicYears] = await Promise.all([
      prisma.branch.findMany({
        where: ctx.isGlobalScope
          ? { instituteId: ctx.instituteId, isActive: true }
          : {
              instituteId: ctx.instituteId,
              isActive: true,
              id: { in: ctx.allowedBranchIds },
            },
        select: { id: true, code: true, name: true },
        orderBy: [{ isHeadquarters: "desc" }, { name: "asc" }],
      }),
      prisma.course.findMany({
        where: { instituteId: ctx.instituteId, isActive: true },
        select: { id: true, code: true, title: true, vertical: true },
        orderBy: { title: "asc" },
      }),
      prisma.academicYear.findMany({
        where: { instituteId: ctx.instituteId, isActive: true },
        select: {
          id: true,
          code: true,
          name: true,
          startDate: true,
          endDate: true,
          isCurrent: true,
        },
        orderBy: { startDate: "desc" },
      }),
    ]);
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
          href="/erp/batches"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Batches Directory
        </Link>
        <h1 className="mt-2 font-display text-2xl font-bold text-navy-900">
          Create Batch Cohort
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Configure a branch-scoped cohort linked to an active course, academic year, shift, and capacity limit.
        </p>
      </div>

      <BatchForm
        mode="create"
        branches={branches}
        courses={courses}
        academicYears={academicYears.map((ay) => ({
          ...ay,
          startDate: ay.startDate.toISOString().slice(0, 10),
          endDate: ay.endDate.toISOString().slice(0, 10),
        }))}
        defaultCourseId={defaultCourseId}
      />
    </div>
  );
}
