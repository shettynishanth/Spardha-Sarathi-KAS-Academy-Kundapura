import Link from "next/link";
import { BookOpen, ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { hasNonPortalPermission } from "@/lib/auth/scope";
import { queryCourseDirectory } from "@/lib/services/academics";
import { COURSE_VERTICALS } from "@/lib/validations/stage4a";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface CoursesPageProps {
  searchParams: Promise<{
    search?: string;
    vertical?: string;
    branchId?: string;
    status?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: string;
  }>;
}

export default async function ErpCoursesPage({ searchParams }: CoursesPageProps) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.COURSES_VIEW);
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
    (sp.sortBy as "createdAt" | "code" | "title" | "durationMonths") ||
    "createdAt";
  const sortOrder = sp.sortOrder === "asc" ? "asc" : "desc";

  const canManageCourses = hasNonPortalPermission(ctx, PERMISSIONS.COURSES_MANAGE);
  const hasStaffView = hasNonPortalPermission(ctx, PERMISSIONS.COURSES_VIEW);

  let directory;
  let branches;
  try {
    [directory, branches] = await Promise.all([
      queryCourseDirectory(ctx, {
        search: sp.search,
        vertical: sp.vertical,
        branchId: sp.branchId,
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
    return `/erp/courses?${p.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900">
            Courses &amp; Academic Catalog
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {directory.totalCount} master course(s) registered in your institute,
            with batch and enrollment counts scoped to your authorized branches.
          </p>
        </div>

        {canManageCourses && (
          <Button asChild variant="accent" size="sm">
            <Link href="/erp/courses/new">
              <Plus className="h-4 w-4" />
              New Course
            </Link>
          </Button>
        )}
      </div>

      {/* Filter Bar */}
      <form
        method="GET"
        action="/erp/courses"
        className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              name="search"
              aria-label="Search courses by code, title, or vertical"
              defaultValue={sp.search ?? ""}
              placeholder="Search code, title, vertical..."
              className="pl-9"
            />
          </div>

          <select
            name="vertical"
            aria-label="Filter courses by exam vertical"
            defaultValue={sp.vertical ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Exam Verticals</option>
            {COURSE_VERTICALS.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>

          <select
            name="branchId"
            aria-label="Filter courses running in branch"
            defaultValue={sp.branchId ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">
              {ctx.isGlobalScope ? "All Branches" : "All Assigned Branches"}
            </option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>

          {hasStaffView ? (
            <select
              name="status"
              aria-label="Filter courses by status"
              defaultValue={statusFilter}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          ) : (
            <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-500">
              Showing active catalog courses
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-3 items-center">
          <select
            name="sortBy"
            aria-label="Sort courses by"
            defaultValue={sortBy}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="createdAt">Sort: Recently Added</option>
            <option value="code">Sort: Course Code</option>
            <option value="title">Sort: Course Title</option>
            <option value="durationMonths">Sort: Duration</option>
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
              <Link href="/erp/courses">Reset</Link>
            </Button>
          </div>
        </div>
      </form>

      {/* Courses Table */}
      <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
        {directory.items.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <BookOpen className="h-8 w-8 text-slate-300 mx-auto" />
            <p className="font-display text-base font-bold text-navy-900">
              No matching courses found
            </p>
            <p className="text-sm text-slate-500">
              Adjust your filters or create a new course to populate the academic catalog.
            </p>
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Course</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Exam Vertical</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Scoped Batches</th>
                <th className="px-4 py-3">Active Students</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {directory.items.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <Link
                      href={`/erp/courses/${c.id}`}
                      className="font-semibold text-navy-900 hover:text-royal-600"
                    >
                      {c.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-semibold text-navy-900 tabular-nums">
                    {c.code}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="gold">{c.vertical}</Badge>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-700">
                    {c.durationMonths} mos
                  </td>
                  <td className="px-4 py-3 tabular-nums text-navy-900 font-medium">
                    {c._count.batches}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-navy-900 font-medium">
                    {c._count.students}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={c.isActive ? "royal" : "neutral"}>
                      {c.isActive ? "ACTIVE" : "ARCHIVED"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/erp/courses/${c.id}`}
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
