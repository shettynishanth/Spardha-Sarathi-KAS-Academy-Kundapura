import Link from "next/link";
import { ChevronLeft, ChevronRight, Layers, Plus, Search } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { hasNonPortalPermission } from "@/lib/auth/scope";
import { queryBatchDirectory } from "@/lib/services/academics";
import { BATCH_SHIFTS } from "@/lib/validations/stage4a";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface BatchesPageProps {
  searchParams: Promise<{
    search?: string;
    branchId?: string;
    courseId?: string;
    academicYearId?: string;
    shift?: string;
    status?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: string;
  }>;
}

export default async function ErpBatchesPage({ searchParams }: BatchesPageProps) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.BATCHES_VIEW);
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
  const page = Math.max(1, Number(sp.page ?? "1") || 1);
  const statusFilter = sp.status ?? "ALL";
  const sortBy =
    (sp.sortBy as "createdAt" | "code" | "name" | "maxCapacity") || "createdAt";
  const sortOrder = sp.sortOrder === "asc" ? "asc" : "desc";

  const canManageBatches = hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_MANAGE);
  const hasStaffView = hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_VIEW);

  let directory;
  let branches;
  let courses;
  let academicYears;
  try {
    [directory, branches, courses, academicYears] = await Promise.all([
      queryBatchDirectory(ctx, {
        search: sp.search,
        branchId: sp.branchId,
        courseId: sp.courseId,
        academicYearId: sp.academicYearId,
        shift: sp.shift,
        status: statusFilter,
        sortBy,
        sortOrder,
        page,
        pageSize: 20,
      }),
      prisma.branch.findMany({
        where: ctx.isGlobalScope
          ? { instituteId: ctx.instituteId, isActive: true }
          : {
              instituteId: ctx.instituteId,
              isActive: true,
              id: { in: ctx.allowedBranchIds },
            },
        select: { id: true, code: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.course.findMany({
        where: { instituteId: ctx.instituteId },
        select: { id: true, code: true, title: true },
        orderBy: { title: "asc" },
      }),
      prisma.academicYear.findMany({
        where: { instituteId: ctx.instituteId },
        select: { id: true, code: true },
        orderBy: { startDate: "desc" },
      }),
    ]);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  const buildPageHref = (targetPage: number) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (v && k !== "page") p.set(k, v);
    }
    p.set("page", String(targetPage));
    return `/erp/batches?${p.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900">
            Batches &amp; Cohorts
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {directory.totalCount} batch cohort(s) within your authorized branch scope.
          </p>
        </div>

        {canManageBatches && (
          <Button asChild variant="accent" size="sm">
            <Link href="/erp/batches/new">
              <Plus className="h-4 w-4" />
              New Batch
            </Link>
          </Button>
        )}
      </div>

      {/* Filter Bar */}
      <form
        method="GET"
        action="/erp/batches"
        className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              name="search"
              aria-label="Search batches by code, name, or course"
              defaultValue={sp.search ?? ""}
              placeholder="Search code, name, course..."
              className="pl-9"
            />
          </div>

          <select
            name="branchId"
            aria-label="Filter batches by branch"
            defaultValue={sp.branchId ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            {(ctx.isGlobalScope || branches.length > 1) && (
              <option value="ALL">
                {ctx.isGlobalScope ? "All Branches" : "All Assigned Branches"}
              </option>
            )}
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>

          <select
            name="courseId"
            aria-label="Filter batches by course"
            defaultValue={sp.courseId ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>

          <select
            name="academicYearId"
            aria-label="Filter batches by academic year"
            defaultValue={sp.academicYearId ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Academic Years</option>
            {academicYears.map((ay) => (
              <option key={ay.id} value={ay.id}>
                {ay.code}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-center">
          <select
            name="shift"
            aria-label="Filter batches by shift"
            defaultValue={sp.shift ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Shifts</option>
            {BATCH_SHIFTS.map((shift) => (
              <option key={shift} value={shift}>
                {shift}
              </option>
            ))}
          </select>

          {hasStaffView ? (
            <select
              name="status"
              aria-label="Filter batches by status"
              defaultValue={statusFilter}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          ) : (
            <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-500 h-10">
              Active cohorts only
            </div>
          )}

          <select
            name="sortBy"
            aria-label="Sort batches by"
            defaultValue={sortBy}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="createdAt">Sort: Recently Added</option>
            <option value="code">Sort: Batch Code</option>
            <option value="name">Sort: Batch Name</option>
            <option value="maxCapacity">Sort: Seat Capacity</option>
          </select>

          <select
            name="sortOrder"
            aria-label="Sort order"
            defaultValue={sortOrder}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="desc">Order: Descending</option>
            <option value="asc">Order: Ascending</option>
          </select>

          <div className="flex gap-2">
            <Button type="submit" size="sm" className="flex-1">
              Apply
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/erp/batches">Reset</Link>
            </Button>
          </div>
        </div>
      </form>

      {/* Directory Table */}
      <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
        {directory.items.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Layers className="h-8 w-8 text-slate-300 mx-auto" />
            <p className="font-display text-base font-bold text-navy-900">
              No matching batches found
            </p>
            <p className="text-sm text-slate-500">
              Adjust search filters or create a new branch batch cohort.
            </p>
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Batch</th>
                <th className="px-4 py-3">Course</th>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Session &amp; Shift</th>
                <th className="px-4 py-3">Capacity</th>
                <th className="px-4 py-3">Faculty</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {directory.items.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <Link
                      href={`/erp/batches/${b.id}`}
                      className="font-semibold text-navy-900 hover:text-royal-600"
                    >
                      {b.name}
                    </Link>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {b.code}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-navy-900 font-medium">{b.course.title}</div>
                    <div className="text-xs text-slate-500">{b.course.code}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {b.branch.code} — {b.branch.name}
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-navy-900 tabular-nums">
                      {b.academicYear.code}
                    </div>
                    <div className="text-xs text-slate-500">{b.shift}</div>
                  </td>
                  <td className="px-4 py-3 tabular-nums font-medium text-navy-900">
                    {b._count.students} / {b.maxCapacity}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-700">
                    {b._count.facultyAssignments}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={b.isActive ? "royal" : "neutral"}>
                      {b.isActive ? "ACTIVE" : "ARCHIVED"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/erp/batches/${b.id}`}
                      className="text-xs font-semibold text-royal-600 hover:text-navy-900"
                    >
                      View →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {directory.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>
            Page {directory.page} of {directory.totalPages} ({directory.totalCount}{" "}
            total)
          </span>
          <div className="flex gap-2">
            {directory.page > 1 && (
              <Button asChild variant="outline" size="sm">
                <Link href={buildPageHref(directory.page - 1)}>
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Link>
              </Button>
            )}
            {directory.page < directory.totalPages && (
              <Button asChild variant="outline" size="sm">
                <Link href={buildPageHref(directory.page + 1)}>
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Link>
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
