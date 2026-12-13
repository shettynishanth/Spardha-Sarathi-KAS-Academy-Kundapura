import Link from "next/link";
import {
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileEdit,
  Plus,
  Search,
} from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import {
  getExaminationDashboardSummary,
  queryExaminationDirectory,
} from "@/lib/services/examinations";
import { resolveExaminationActorCapabilities } from "@/lib/services/examination-scope";
import { sanitizeUuidFilter } from "@/lib/validations/ids";
import {
  EXAM_RESULT_STATUSES,
  EXAM_RESULT_STATUS_LABELS,
  EXAM_TYPES,
  EXAM_TYPE_LABELS,
} from "@/lib/validations/stage4d";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import {
  ExamActiveBadge,
  ExamResultStatusBadge,
  ExamTypeBadge,
} from "@/components/erp/exams/ExamStatusBadges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ExamsPageProps {
  searchParams: Promise<{
    search?: string;
    examType?: string;
    branchId?: string;
    academicYearId?: string;
    resultStatus?: string;
    status?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: string;
  }>;
}

export default async function ErpExamsPage({ searchParams }: ExamsPageProps) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.EXAMINATIONS_VIEW);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return <ForbiddenView message={err.message} />;
    }
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  const caps = resolveExaminationActorCapabilities(ctx);
  if (!caps.canView) {
    return (
      <ForbiddenView
        title="Examination Access Denied"
        message="You do not have permission to view examinations."
      />
    );
  }

  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? "1") || 1);
  const statusFilter = sp.status ?? "ALL";
  const sortBy =
    sp.sortBy === "createdAt" || sp.sortBy === "code" || sp.sortBy === "name"
      ? sp.sortBy
      : "startDate";
  const sortOrder = sp.sortOrder === "asc" ? "asc" : "desc";
  const safeBranchFilter = sanitizeUuidFilter(sp.branchId);

  let summary;
  let directory;
  let branches;
  let academicYears;

  try {
    [summary, directory, branches, academicYears] = await Promise.all([
      getExaminationDashboardSummary(ctx, safeBranchFilter),
      queryExaminationDirectory(ctx, {
        search: sp.search,
        examType: sp.examType,
        branchId: sp.branchId,
        academicYearId: sp.academicYearId,
        resultStatus: sp.resultStatus,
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
        orderBy: [{ isHeadquarters: "desc" }, { name: "asc" }],
      }),
      prisma.academicYear.findMany({
        where: { instituteId: ctx.instituteId },
        select: { id: true, code: true, name: true },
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
    return `/erp/exams?${p.toString()}`;
  };

  const formatDate = (d: Date) => d.toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900">
            Examinations &amp; Schedules
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {caps.isPortalOnlyView
              ? "Published examinations you are registered for."
              : `${directory.totalCount} examination(s) scoped to your authorized branch and institute access.`}
          </p>
        </div>

        {caps.canManage && (
          <Button asChild variant="accent" size="sm">
            <Link href="/erp/exams/new">
              <Plus className="h-4 w-4" />
              New Examination
            </Link>
          </Button>
        )}
      </div>

      {/* Dashboard KPI Strip */}
      <div
        className={`grid gap-4 sm:grid-cols-2 ${caps.isPortalOnlyView ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}
      >
        <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Examinations
            </span>
            <ClipboardCheck className="h-4 w-4 text-royal-600" />
          </div>
          <div className="mt-3 font-display text-3xl font-bold text-navy-900 tabular-nums">
            {summary.totalExaminations}
          </div>
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Active Examinations
            </span>
            <CheckCircle2 className="h-4 w-4 text-royal-600" />
          </div>
          <div className="mt-3 font-display text-3xl font-bold text-navy-900 tabular-nums">
            {summary.activeExaminations}
          </div>
        </div>

        {!caps.isPortalOnlyView && (
          <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Draft Examinations
              </span>
              <FileEdit className="h-4 w-4 text-saffron-600" />
            </div>
            <div className="mt-3 font-display text-3xl font-bold text-navy-900 tabular-nums">
              {summary.draftExaminations}
            </div>
          </div>
        )}

        <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Upcoming Schedule
            </span>
            <CalendarClock className="h-4 w-4 text-royal-600" />
          </div>
          <div className="mt-3 font-display text-3xl font-bold text-navy-900 tabular-nums">
            {summary.upcomingExaminations}
          </div>
        </div>
      </div>

      {/* Recent / Scheduled Examinations Snapshot */}
      <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-navy-900">
            Recent &amp; Scheduled Examinations
          </h2>
          <span className="text-xs text-slate-500">
            Showing up to 5 scoped examinations
          </span>
        </div>

        {summary.recentExaminations.length === 0 ? (
          <p className="text-sm text-slate-500 py-3">
            No examinations scheduled in your current scope yet.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {summary.recentExaminations.map((exam) => (
              <Link
                key={exam.id}
                href={`/erp/exams/${exam.id}`}
                className="rounded-md border border-slate-200 p-3.5 hover:border-royal-600/60 hover:bg-slate-50/70 transition-colors space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-royal-600 tabular-nums">
                      {exam.code}
                    </div>
                    <div className="font-semibold text-sm text-navy-900 truncate">
                      {exam.name}
                    </div>
                  </div>
                  <ExamActiveBadge isActive={exam.isActive} />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <ExamTypeBadge examType={exam.examType} />
                  <ExamResultStatusBadge status={exam.resultStatus} />
                </div>
                <div className="text-xs text-slate-600 tabular-nums">
                  {formatDate(exam.startDate)} to {formatDate(exam.endDate)} •{" "}
                  {exam.branch.code}
                  {exam.batch ? ` • ${exam.batch.code}` : " • All Batches"}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Filter Bar */}
      <form
        method="GET"
        action="/erp/exams"
        className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              name="search"
              aria-label="Search examinations by name or code"
              defaultValue={sp.search ?? ""}
              placeholder="Search name or code..."
              className="pl-9"
            />
          </div>

          <select
            name="examType"
            aria-label="Filter by examination type"
            defaultValue={sp.examType ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Examination Types</option>
            {EXAM_TYPES.map((t) => (
              <option key={t} value={t}>
                {EXAM_TYPE_LABELS[t]}
              </option>
            ))}
          </select>

          <select
            name="branchId"
            aria-label="Filter by branch"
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

          <select
            name="academicYearId"
            aria-label="Filter by academic year"
            defaultValue={sp.academicYearId ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Academic Years</option>
            {academicYears.map((ay) => (
              <option key={ay.id} value={ay.id}>
                {ay.code} — {ay.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-center">
          {!caps.isPortalOnlyView ? (
            <>
              <select
                name="status"
                aria-label="Filter by active status"
                defaultValue={statusFilter}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              >
                <option value="ALL">All Active States</option>
                <option value="ACTIVE">Active Only</option>
                <option value="INACTIVE">Inactive Only</option>
              </select>

              <select
                name="resultStatus"
                aria-label="Filter by workflow status"
                defaultValue={sp.resultStatus ?? "ALL"}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              >
                <option value="ALL">All Workflow Statuses</option>
                {EXAM_RESULT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {EXAM_RESULT_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <div className="lg:col-span-2 flex h-10 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-500">
              Showing published active examinations only
            </div>
          )}

          <select
            name="sortBy"
            aria-label="Sort examinations by"
            defaultValue={sortBy}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="startDate">Sort: Exam Start Date</option>
            <option value="createdAt">Sort: Recently Created</option>
            <option value="code">Sort: Code</option>
            <option value="name">Sort: Name</option>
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
              <Link href="/erp/exams">Reset</Link>
            </Button>
          </div>
        </div>
      </form>

      {/* Examination Directory (Empty / Mobile Cards / Desktop Table) */}
      <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-hidden">
        {directory.items.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <ClipboardCheck className="h-8 w-8 text-slate-300 mx-auto" />
            <p className="font-display text-base font-bold text-navy-900">
              No matching examinations found
            </p>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Adjust your search or filters, or create a new examination schedule
              within your branch and course catalog.
            </p>
            {caps.canManage && (
              <div className="pt-1">
                <Button asChild variant="accent" size="sm">
                  <Link href="/erp/exams/new">
                    <Plus className="h-4 w-4" />
                    Create First Examination
                  </Link>
                </Button>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="divide-y divide-slate-100 md:hidden">
              {directory.items.map((exam) => (
                <div key={exam.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-royal-600 tabular-nums">
                        {exam.code}
                      </div>
                      <Link
                        href={`/erp/exams/${exam.id}`}
                        className="font-semibold text-navy-900 hover:text-royal-600"
                      >
                        {exam.name}
                      </Link>
                    </div>
                    <ExamActiveBadge isActive={exam.isActive} />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <ExamTypeBadge examType={exam.examType} />
                    <ExamResultStatusBadge status={exam.resultStatus} />
                  </div>
                  <div className="text-xs text-slate-600 space-y-0.5 tabular-nums">
                    <div>
                      {exam.branch.code} • {exam.academicYear.code} •{" "}
                      {exam.course.title}
                    </div>
                    <div>
                      {exam.batch
                        ? `Batch: ${exam.batch.code} — ${exam.batch.name}`
                        : "Scope: All Batches (Course-Wide)"}
                    </div>
                    <div>
                      Dates: {formatDate(exam.startDate)} to{" "}
                      {formatDate(exam.endDate)}
                    </div>
                    <div>
                      Subjects: {exam._count.subjects} • Registrations:{" "}
                      {exam._count.registrations}
                    </div>
                  </div>
                  <div className="pt-1">
                    <Link
                      href={`/erp/exams/${exam.id}`}
                      className="text-xs font-semibold text-royal-600 hover:text-navy-900"
                    >
                      Open Examination →
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Examination</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Branch &amp; Course</th>
                    <th className="px-4 py-3">Schedule</th>
                    <th className="px-4 py-3">Counts</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {directory.items.map((exam) => (
                    <tr key={exam.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <Link
                          href={`/erp/exams/${exam.id}`}
                          className="font-semibold text-navy-900 hover:text-royal-600 block"
                        >
                          {exam.name}
                        </Link>
                        <span className="text-xs text-slate-500 tabular-nums">
                          {exam.code}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <ExamTypeBadge examType={exam.examType} />
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <div className="font-medium text-navy-900">
                          {exam.branch.code} • {exam.academicYear.code}
                        </div>
                        <div>{exam.course.title}</div>
                        <div className="text-slate-500">
                          {exam.batch
                            ? `Batch: ${exam.batch.code}`
                            : "All Batches"}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 tabular-nums">
                        <div className="font-medium text-navy-900">
                          {formatDate(exam.startDate)} →{" "}
                          {formatDate(exam.endDate)}
                        </div>
                        {exam.registrationDeadline && (
                          <div className="text-slate-500">
                            Reg. by {formatDate(exam.registrationDeadline)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 tabular-nums">
                        <div>{exam._count.subjects} subject(s)</div>
                        <div>{exam._count.registrations} registered</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <ExamActiveBadge isActive={exam.isActive} />
                          <ExamResultStatusBadge status={exam.resultStatus} />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/erp/exams/${exam.id}`}
                          className="text-xs font-semibold text-royal-600 hover:text-navy-900"
                        >
                          View →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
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
