import Link from "next/link";
import { ChevronLeft, ChevronRight, Layers, Plus, Search } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { buildBranchScopeFilter, hasNonPortalPermission } from "@/lib/auth/scope";
import { queryEnrollmentDirectory } from "@/lib/services/enrollments";
import { formatEnrollmentRef } from "@/lib/services/enrollment-scope";
import { ENROLLMENT_HISTORY_STATUSES } from "@/lib/validations/stage4b";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface EnrollmentsPageProps {
  searchParams: Promise<{
    search?: string;
    branchId?: string;
    courseId?: string;
    batchId?: string;
    academicYearId?: string;
    status?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: string;
  }>;
}

function getStatusBadgeClass(status: string, isCurrent: boolean): string {
  if (status === "ACTIVE" && isCurrent) {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (status === "TRANSFERRED") {
    return "border-royal-600/20 bg-royal-50 text-royal-700";
  }
  if (status === "WITHDRAWN" || status === "SUSPENDED") {
    return "border-red-200 bg-red-50 text-red-700";
  }
  return "border-slate-200 bg-slate-100 text-slate-700";
}

export default async function ErpEnrollmentsPage({
  searchParams,
}: EnrollmentsPageProps) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.STUDENTS_VIEW);
    if (
      !hasNonPortalPermission(ctx, PERMISSIONS.STUDENTS_VIEW) ||
      !hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_VIEW)
    ) {
      throw new AuthorizationError(
        "Forbidden: missing non-portal student enrollment permissions.",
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
  const page = Math.max(1, Number(sp.page ?? "1") || 1);
  const statusFilter = sp.status ?? "ALL";
  const sortBy =
    (sp.sortBy as "effectiveFrom" | "createdAt" | "status" | "studentName") ||
    "effectiveFrom";
  const sortOrder = sp.sortOrder === "asc" ? "asc" : "desc";

  const canManageEnrollments =
    hasNonPortalPermission(ctx, PERMISSIONS.STUDENTS_MANAGE) &&
    hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_VIEW);
  const branchScope = buildBranchScopeFilter(ctx);

  let directory;
  let branches;
  let courses;
  let batches;
  let academicYears;

  try {
    [directory, branches, courses, batches, academicYears] = await Promise.all([
      queryEnrollmentDirectory(ctx, {
        search: sp.search,
        branchId: sp.branchId,
        courseId: sp.courseId,
        batchId: sp.batchId,
        academicYearId: sp.academicYearId,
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
      prisma.batch.findMany({
        where: branchScope,
        select: { id: true, code: true, name: true },
        orderBy: { name: "asc" },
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
    return `/erp/enrollments?${p.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900">
            Student Enrollments &amp; Batch Allocation
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {directory.totalCount} enrollment record(s) within your authorized branch
            scope.
          </p>
        </div>

        {canManageEnrollments && (
          <Button asChild variant="accent" size="sm">
            <Link href="/erp/enrollments/new">
              <Plus className="h-4 w-4" />
              New Enrollment
            </Link>
          </Button>
        )}
      </div>

      {/* Filter Bar */}
      <form
        method="GET"
        action="/erp/enrollments"
        className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              name="search"
              aria-label="Search enrollments by admission number, student, batch, or course"
              defaultValue={sp.search ?? ""}
              placeholder="Search student, admission #, batch..."
              className="pl-9"
            />
          </div>

          <select
            name="branchId"
            aria-label="Filter enrollments by branch"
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
            aria-label="Filter enrollments by course"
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
            name="batchId"
            aria-label="Filter enrollments by batch"
            defaultValue={sp.batchId ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-center">
          <select
            name="academicYearId"
            aria-label="Filter enrollments by academic year"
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

          <select
            name="status"
            aria-label="Filter enrollments by status"
            defaultValue={statusFilter}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Statuses</option>
            {ENROLLMENT_HISTORY_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            name="sortBy"
            aria-label="Sort enrollments by"
            defaultValue={sortBy}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="effectiveFrom">Sort: Effective Date</option>
            <option value="createdAt">Sort: Recently Recorded</option>
            <option value="studentName">Sort: Student Name</option>
            <option value="status">Sort: Status</option>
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
              <Link href="/erp/enrollments">Reset</Link>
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
              No matching enrollment records found
            </p>
            <p className="text-sm text-slate-500">
              Adjust your search filters or allocate an active student to a batch.
            </p>
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Course &amp; Session</th>
                <th className="px-4 py-3">Batch &amp; Branch</th>
                <th className="px-4 py-3">Effective Period</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {directory.items.map((item) => {
                const effFromIso = item.effectiveFrom.toISOString().slice(0, 10);
                const effToIso = item.effectiveTo
                  ? item.effectiveTo.toISOString().slice(0, 10)
                  : "Present";
                const refCode = formatEnrollmentRef(
                  item.effectiveFrom.toISOString(),
                  item.id
                );

                return (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/erp/enrollments/${item.id}`}
                        className="font-semibold text-navy-900 hover:text-royal-600 tabular-nums"
                      >
                        {refCode}
                      </Link>
                      {item.isCurrent && (
                        <div className="text-[11px] font-medium text-emerald-700">
                          Current Record
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/erp/students/${item.student.id}`}
                        className="font-semibold text-navy-900 hover:text-royal-600"
                      >
                        {item.student.user.fullName}
                      </Link>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {item.student.admissionNumber}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800">
                        {item.course ? `${item.course.code} — ${item.course.title}` : "—"}
                      </div>
                      <div className="text-xs text-slate-500">
                        {item.academicYear?.code ?? "Session Unassigned"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {item.batch ? (
                        <Link
                          href={`/erp/batches/${item.batch.id}`}
                          className="font-medium text-navy-900 hover:text-royal-600"
                        >
                          {item.batch.code} — {item.batch.name}
                        </Link>
                      ) : (
                        <span className="text-slate-400">No batch assigned</span>
                      )}
                      <div className="text-xs text-slate-500">
                        {item.branch.code} — {item.branch.name}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 tabular-nums">
                      <div>{effFromIso}</div>
                      <div className="text-slate-500">to {effToIso}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant="neutral"
                        className={getStatusBadgeClass(item.status, item.isCurrent)}
                      >
                        {item.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/erp/enrollments/${item.id}`}>Manage</Link>
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {directory.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>
            Page {directory.page} of {directory.totalPages} ({directory.totalCount}{" "}
            records)
          </span>
          <div className="flex items-center gap-2">
            {directory.page > 1 ? (
              <Button asChild variant="outline" size="sm">
                <Link href={buildPageHref(directory.page - 1)}>
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Link>
              </Button>
            ) : (
              <Button variant="outline" size="sm" disabled>
                <ChevronLeft className="h-4 w-4" />
                Previous
              </Button>
            )}
            {directory.page < directory.totalPages ? (
              <Button asChild variant="outline" size="sm">
                <Link href={buildPageHref(directory.page + 1)}>
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Link>
              </Button>
            ) : (
              <Button variant="outline" size="sm" disabled>
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
