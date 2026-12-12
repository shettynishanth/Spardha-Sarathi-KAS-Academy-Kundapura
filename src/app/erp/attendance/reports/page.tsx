import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Download,
} from "lucide-react";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import {
  getAttendanceReportsData,
  getAttendanceSelectableOptions,
} from "@/lib/services/attendance";
import {
  DEFAULT_LOW_ATTENDANCE_THRESHOLD,
  formatAttendancePercentage,
  resolveAttendanceActorCapabilities,
} from "@/lib/services/attendance-scope";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { AttendanceSubNav } from "@/components/erp/attendance/AttendanceSubNav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface AttendanceReportsPageProps {
  searchParams: Promise<{
    branchId?: string;
    courseId?: string;
    batchId?: string;
    academicYearId?: string;
    month?: string;
    dateFrom?: string;
    dateTo?: string;
    lowThreshold?: string;
    studentPage?: string;
  }>;
}

export default async function AttendanceReportsPage({
  searchParams,
}: AttendanceReportsPageProps) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.ATTENDANCE_VIEW);
    const caps = resolveAttendanceActorCapabilities(ctx);
    if (!caps.canViewStaffAttendance) {
      throw new AuthorizationError(
        "Forbidden: attendance reports are restricted to authorized staff and faculty.",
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
  const threshold = Number(sp.lowThreshold ?? DEFAULT_LOW_ATTENDANCE_THRESHOLD);
  const studentPage = Math.max(1, Number(sp.studentPage ?? "1") || 1);

  let report;
  let options;
  try {
    [report, options] = await Promise.all([
      getAttendanceReportsData(ctx, {
        branchId: sp.branchId,
        courseId: sp.courseId,
        batchId: sp.batchId,
        academicYearId: sp.academicYearId,
        month: sp.month,
        dateFrom: sp.dateFrom,
        dateTo: sp.dateTo,
        lowThreshold: Number.isFinite(threshold)
          ? threshold
          : DEFAULT_LOW_ATTENDANCE_THRESHOLD,
        studentPage,
        studentPageSize: 20,
      }),
      getAttendanceSelectableOptions(ctx),
    ]);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  if (report.status === "FORBIDDEN") {
    return <ForbiddenView message="Access to attendance reports is denied." />;
  }

  const buildQueryHref = (basePath: string, overrides?: Record<string, string>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (v && k !== "studentPage") p.set(k, v);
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
            Attendance Reports &amp; Low-Attendance Tracking
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Percentage Policy: <code>(PRESENT + LATE) / (PRESENT + ABSENT + LATE) &times; 100</code>{" "}
            &bull; <strong>ON_LEAVE</strong> is excluded from the denominator.
          </p>
        </div>

        <Button asChild variant="outline" size="sm">
          <a
            href={buildQueryHref("/api/erp/attendance/export", {
              ...(report.resolvedFrom ? { dateFrom: report.resolvedFrom } : {}),
              ...(report.resolvedTo ? { dateTo: report.resolvedTo } : {}),
            })}
          >
            <Download className="h-4 w-4" />
            Export Register CSV
          </a>
        </Button>
      </div>

      <AttendanceSubNav canMark={report.caps.canMarkAttendance} />

      {/* Filter Bar */}
      <form
        method="GET"
        action="/erp/attendance/reports"
        className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select
            name="branchId"
            aria-label="Filter reports by branch"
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
            aria-label="Filter reports by course"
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
            aria-label="Filter reports by batch"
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
            aria-label="Filter reports by academic year"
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

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-center">
          <Input
            name="month"
            type="month"
            aria-label="Filter by month"
            defaultValue={sp.month ?? ""}
            title="Month (YYYY-MM)"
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
          <Input
            name="lowThreshold"
            type="number"
            min={1}
            max={100}
            aria-label="Low attendance threshold percentage"
            defaultValue={String(report.threshold)}
            placeholder="Threshold % (75)"
            title="Low-attendance threshold %"
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" className="flex-1">
              Run Report
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/erp/attendance/reports">Reset</Link>
            </Button>
          </div>
        </div>
      </form>

      {/* Overall Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-xs text-slate-500 block">Total Records</span>
          <strong className="text-xl font-display text-navy-900 tabular-nums">
            {report.overallSummary.totalMarked}
          </strong>
        </div>
        <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <span className="text-xs text-emerald-700 block">Present</span>
          <strong className="text-xl font-display text-emerald-800 tabular-nums">
            {report.overallSummary.present}
          </strong>
        </div>
        <div className="rounded-md border border-amber-200 bg-amber-50/70 p-4 shadow-sm">
          <span className="text-xs text-amber-800 block">Late</span>
          <strong className="text-xl font-display text-amber-900 tabular-nums">
            {report.overallSummary.late}
          </strong>
        </div>
        <div className="rounded-md border border-red-200 bg-red-50/70 p-4 shadow-sm">
          <span className="text-xs text-red-700 block">Absent</span>
          <strong className="text-xl font-display text-red-800 tabular-nums">
            {report.overallSummary.absent}
          </strong>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 p-4 shadow-sm">
          <span className="text-xs text-slate-600 block">On Leave (Excluded)</span>
          <strong className="text-xl font-display text-navy-900 tabular-nums">
            {report.overallSummary.onLeave}
          </strong>
        </div>
        <div className="rounded-md border border-royal-600/20 bg-royal-50/70 p-4 shadow-sm">
          <span className="text-xs text-royal-700 block">Overall Rate</span>
          <strong className="text-xl font-display text-navy-900 tabular-nums">
            {formatAttendancePercentage(report.overallSummary.attendancePercentage)}
          </strong>
        </div>
      </div>

      {/* Low Attendance Alert Table */}
      <div className="rounded-md border border-amber-200 bg-white shadow-sm overflow-x-auto">
        <div className="px-5 py-4 border-b border-amber-200 bg-amber-50/60 flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-navy-900 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700" />
            Low-Attendance Students (&lt; {report.threshold}%):{" "}
            {report.lowAttendanceStudents.length}
          </h2>
        </div>
        {report.lowAttendanceStudents.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">
            No students currently fall below the {report.threshold}% attendance
            threshold for the selected filters.
          </p>
        ) : (
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Student</th>
                <th className="px-4 py-2.5">Branch &amp; Batch</th>
                <th className="px-4 py-2.5">Present + Late</th>
                <th className="px-4 py-2.5">Absent</th>
                <th className="px-4 py-2.5">Leave</th>
                <th className="px-4 py-2.5 text-right">Attendance %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.lowAttendanceStudents.slice(0, 30).map((stu) => (
                <tr key={stu.studentId} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/erp/students/${stu.studentId}`}
                      className="font-semibold text-navy-900 hover:text-royal-600"
                    >
                      {stu.fullName}
                    </Link>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {stu.admissionNumber}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-700">
                    {stu.branchCode} &bull; {stu.currentBatchLabel}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums">
                    {stu.summary.present + stu.summary.late} /{" "}
                    {stu.summary.eligibleDenominator}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-red-700">
                    {stu.summary.absent}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-600">
                    {stu.summary.onLeave}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Badge
                      variant="neutral"
                      className="border-red-200 bg-red-50 text-red-700 tabular-nums"
                    >
                      {formatAttendancePercentage(stu.summary.attendancePercentage)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Batch-wise & Monthly Reports */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-navy-900 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-navy-900" />
              Batch-wise Summary
            </h2>
          </div>
          {report.batchSummaries.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No batch attendance recorded yet.</p>
          ) : (
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Batch</th>
                  <th className="px-3 py-2.5">Sessions</th>
                  <th className="px-3 py-2.5">P+L / Elig.</th>
                  <th className="px-3 py-2.5">Leave</th>
                  <th className="px-3 py-2.5 text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.batchSummaries.map((b) => (
                  <tr key={b.batchId}>
                    <td className="px-3 py-2.5">
                      <Link
                        href={`/erp/batches/${b.batchId}`}
                        className="font-medium text-navy-900 hover:text-royal-600"
                      >
                        {b.code} — {b.name}
                      </Link>
                      <div className="text-[11px] text-slate-500">
                        {b.branchCode} &bull; {b.academicYearCode}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">{b.sessionsCount}</td>
                    <td className="px-3 py-2.5 tabular-nums">
                      {b.summary.present + b.summary.late} /{" "}
                      {b.summary.eligibleDenominator}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">{b.summary.onLeave}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                      {formatAttendancePercentage(b.summary.attendancePercentage)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-navy-900">
              Monthly Attendance Summary
            </h2>
          </div>
          {report.monthlySummaries.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No monthly data yet.</p>
          ) : (
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Month</th>
                  <th className="px-3 py-2.5">Present</th>
                  <th className="px-3 py-2.5">Late</th>
                  <th className="px-3 py-2.5">Absent</th>
                  <th className="px-3 py-2.5">Leave</th>
                  <th className="px-3 py-2.5 text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.monthlySummaries.map((m) => (
                  <tr key={m.month}>
                    <td className="px-3 py-2.5 font-medium tabular-nums">{m.month}</td>
                    <td className="px-3 py-2.5 tabular-nums text-emerald-700">
                      {m.summary.present}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-amber-800">
                      {m.summary.late}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-red-700">
                      {m.summary.absent}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-slate-600">
                      {m.summary.onLeave}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                      {formatAttendancePercentage(m.summary.attendancePercentage)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Daily Batch Summary */}
      <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-navy-900">
            Daily Batch Attendance Summary (Recent 50 Sessions)
          </h2>
        </div>
        {report.dailyBatchSummaries.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">
            No daily batch attendance sessions recorded for the selected filters.
          </p>
        ) : (
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Batch</th>
                <th className="px-4 py-2.5">Present</th>
                <th className="px-4 py-2.5">Late</th>
                <th className="px-4 py-2.5">Absent</th>
                <th className="px-4 py-2.5">Leave</th>
                <th className="px-4 py-2.5 text-right">Attendance %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.dailyBatchSummaries.map((d) => (
                <tr key={`${d.date}-${d.batchId}`}>
                  <td className="px-4 py-2.5 tabular-nums font-medium">{d.date}</td>
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/erp/attendance/register?batchId=${d.batchId}&date=${d.date}`}
                      className="text-navy-900 hover:text-royal-600 font-medium"
                    >
                      {d.branchCode} &bull; {d.batchCode} — {d.batchName}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-emerald-700">
                    {d.summary.present}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-amber-800">
                    {d.summary.late}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-red-700">
                    {d.summary.absent}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-600">
                    {d.summary.onLeave}
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                    {formatAttendancePercentage(d.summary.attendancePercentage)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Student-wise Attendance Summary (Paginated) */}
      <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-navy-900">
            Student-wise Attendance Summary ({report.studentTotalCount})
          </h2>
        </div>

        {report.pagedStudents.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">
            No student attendance records available for the selected filters.
          </p>
        ) : (
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Student</th>
                <th className="px-4 py-2.5">Branch &amp; Batch</th>
                <th className="px-4 py-2.5">Present</th>
                <th className="px-4 py-2.5">Late</th>
                <th className="px-4 py-2.5">Absent</th>
                <th className="px-4 py-2.5">Leave</th>
                <th className="px-4 py-2.5 text-right">Attendance %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.pagedStudents.map((stu) => (
                <tr key={stu.studentId} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/erp/students/${stu.studentId}`}
                      className="font-semibold text-navy-900 hover:text-royal-600"
                    >
                      {stu.fullName}
                    </Link>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {stu.admissionNumber}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-700">
                    {stu.branchCode} &bull; {stu.currentBatchLabel}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-emerald-700">
                    {stu.summary.present}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-amber-800">
                    {stu.summary.late}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-red-700">
                    {stu.summary.absent}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-600">
                    {stu.summary.onLeave}
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                    {formatAttendancePercentage(stu.summary.attendancePercentage)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {report.studentTotalPages > 1 && (
          <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>
              Page {report.studentPage} of {report.studentTotalPages}
            </span>
            <div className="flex items-center gap-2">
              {report.studentPage > 1 ? (
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={buildQueryHref("/erp/attendance/reports", {
                      studentPage: String(report.studentPage - 1),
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
              {report.studentPage < report.studentTotalPages ? (
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={buildQueryHref("/erp/attendance/reports", {
                      studentPage: String(report.studentPage + 1),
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
    </div>
  );
}
