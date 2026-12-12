import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Search,
} from "lucide-react";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import {
  getAttendanceSelectableOptions,
  queryAttendanceRegister,
} from "@/lib/services/attendance";
import { resolveAttendanceActorCapabilities } from "@/lib/services/attendance-scope";
import { ATTENDANCE_STATUS_VALUES } from "@/lib/validations/stage4c";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { AttendanceStatusBadge } from "@/components/erp/attendance/AttendanceStatusBadge";
import { AttendanceSubNav } from "@/components/erp/attendance/AttendanceSubNav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface AttendanceRegisterPageProps {
  searchParams: Promise<{
    search?: string;
    branchId?: string;
    courseId?: string;
    batchId?: string;
    academicYearId?: string;
    status?: string;
    date?: string;
    dateFrom?: string;
    dateTo?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: string;
  }>;
}

export default async function AttendanceRegisterPage({
  searchParams,
}: AttendanceRegisterPageProps) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.ATTENDANCE_VIEW);
    const caps = resolveAttendanceActorCapabilities(ctx);
    if (!caps.canViewStaffAttendance) {
      throw new AuthorizationError(
        "Forbidden: staff/faculty attendance register access denied.",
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
  const sortBy =
    (sp.sortBy as "attendanceDate" | "studentName" | "status" | "createdAt") ||
    "attendanceDate";
  const sortOrder = sp.sortOrder === "asc" ? "asc" : "desc";

  let register;
  let options;
  try {
    [register, options] = await Promise.all([
      queryAttendanceRegister(ctx, {
        search: sp.search,
        branchId: sp.branchId,
        courseId: sp.courseId,
        batchId: sp.batchId,
        academicYearId: sp.academicYearId,
        status: sp.status,
        date: sp.date,
        dateFrom: sp.dateFrom,
        dateTo: sp.dateTo,
        sortBy,
        sortOrder,
        page,
        pageSize: 25,
      }),
      getAttendanceSelectableOptions(ctx),
    ]);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  if (register.status === "FORBIDDEN") {
    return <ForbiddenView message="Access to attendance register is denied." />;
  }

  const buildQueryHref = (basePath: string, overrides?: Record<string, string>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (v && k !== "page") p.set(k, v);
    }
    if (overrides) {
      for (const [k, v] of Object.entries(overrides)) {
        p.set(k, v);
      }
    }
    const qs = p.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900">
            Attendance Register
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {register.totalCount} attendance record(s) within your authorized scope.
          </p>
        </div>

        <Button asChild variant="outline" size="sm">
          <a href={buildQueryHref("/api/erp/attendance/export")}>
            <Download className="h-4 w-4" />
            Export CSV
          </a>
        </Button>
      </div>

      <AttendanceSubNav canMark={register.caps.canMarkAttendance} />

      {/* Filter Bar */}
      <form
        method="GET"
        action="/erp/attendance/register"
        className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              name="search"
              aria-label="Search register by student name, admission number, or batch"
              defaultValue={sp.search ?? ""}
              placeholder="Search student, admission #, batch..."
              className="pl-9"
            />
          </div>

          <select
            name="branchId"
            aria-label="Filter by branch"
            defaultValue={sp.branchId ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            {(ctx.isGlobalScope || options.branches.length > 1) && (
              <option value="ALL">
                {ctx.isGlobalScope ? "All Branches" : "All Assigned Branches"}
              </option>
            )}
            {options.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>

          <select
            name="courseId"
            aria-label="Filter by course"
            defaultValue={sp.courseId ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Courses</option>
            {options.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>

          <select
            name="batchId"
            aria-label="Filter by batch"
            defaultValue={sp.batchId ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Batches</option>
            {options.batches.map((b) => (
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
            {options.academicYears.map((ay) => (
              <option key={ay.id} value={ay.id}>
                {ay.code}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 items-center">
          <Input
            name="date"
            type="date"
            aria-label="Exact attendance date"
            defaultValue={sp.date ?? ""}
            title="Exact date"
          />
          <Input
            name="dateFrom"
            type="date"
            aria-label="From date"
            defaultValue={sp.dateFrom ?? ""}
            title="From date"
          />
          <Input
            name="dateTo"
            type="date"
            aria-label="To date"
            defaultValue={sp.dateTo ?? ""}
            title="To date"
          />

          <select
            name="status"
            aria-label="Filter by attendance status"
            defaultValue={sp.status ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Statuses</option>
            {ATTENDANCE_STATUS_VALUES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            name="sortBy"
            aria-label="Sort register by"
            defaultValue={sortBy}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="attendanceDate">Sort: Date</option>
            <option value="studentName">Sort: Student Name</option>
            <option value="status">Sort: Status</option>
            <option value="createdAt">Sort: Recorded At</option>
          </select>

          <div className="flex gap-2">
            <Button type="submit" size="sm" className="flex-1">
              Apply
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/erp/attendance/register">Reset</Link>
            </Button>
          </div>
        </div>
      </form>

      {/* Register Table */}
      <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
        {register.items.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <ClipboardList className="h-8 w-8 text-slate-300 mx-auto" />
            <p className="font-display text-base font-bold text-navy-900">
              No attendance records match your filters
            </p>
            <p className="text-sm text-slate-500">
              Adjust the date/batch filters or mark daily batch attendance.
            </p>
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Batch &amp; Course</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Marked By</th>
                <th className="px-4 py-3">Last Modified</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {register.items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 tabular-nums font-medium text-navy-900">
                    {item.attendanceDate.toISOString().slice(0, 10)}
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
                  <td className="px-4 py-3 text-xs">
                    <Link
                      href={`/erp/batches/${item.batch.id}`}
                      className="font-medium text-navy-900 hover:text-royal-600"
                    >
                      {item.batch.code} — {item.batch.name}
                    </Link>
                    <div className="text-slate-500">
                      {item.branch.code} &bull; {item.course.code} (
                      {item.academicYear.code})
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <AttendanceStatusBadge status={item.status} />
                    {item.remarks && (
                      <div className="text-[11px] text-slate-500 mt-0.5 max-w-[180px] truncate">
                        {item.remarks}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    {item.markedByUser.fullName}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {item.lastModifiedByUser ? (
                      <div>
                        <span>{item.lastModifiedByUser.fullName}</span>
                        <div className="text-[11px] text-slate-500">
                          {item._count.correctionHistory} correction(s)
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-400">Original</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/erp/attendance/${item.id}`}>
                        {register.caps.canManageCorrections ? "Inspect / Edit" : "View"}
                      </Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {register.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>
            Page {register.page} of {register.totalPages} ({register.totalCount} records)
          </span>
          <div className="flex items-center gap-2">
            {register.page > 1 ? (
              <Button asChild variant="outline" size="sm">
                <Link
                  href={buildQueryHref("/erp/attendance/register", {
                    page: String(register.page - 1),
                  })}
                >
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
            {register.page < register.totalPages ? (
              <Button asChild variant="outline" size="sm">
                <Link
                  href={buildQueryHref("/erp/attendance/register", {
                    page: String(register.page + 1),
                  })}
                >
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
