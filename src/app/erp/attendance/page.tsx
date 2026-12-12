import Link from "next/link";
import { CalendarCheck, ClipboardList, Clock, Layers } from "lucide-react";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { getAttendanceDashboardData } from "@/lib/services/attendance";
import { formatAttendancePercentage } from "@/lib/services/attendance-scope";
import { getTodayIsoInKolkata } from "@/lib/validations/stage4c";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { AttendanceStatusBadge } from "@/components/erp/attendance/AttendanceStatusBadge";
import { AttendanceSubNav } from "@/components/erp/attendance/AttendanceSubNav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface AttendanceDashboardPageProps {
  searchParams: Promise<{ date?: string }>;
}

export default async function ErpAttendanceDashboardPage({
  searchParams,
}: AttendanceDashboardPageProps) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.ATTENDANCE_VIEW);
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
  let data;
  try {
    data = await getAttendanceDashboardData(ctx, sp.date);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  if (data.mode === "FORBIDDEN") {
    return (
      <ForbiddenView
        title="Attendance Access Denied"
        message="You do not have permission to view attendance records."
      />
    );
  }

  if (data.mode === "PORTAL") {
    const { students } = data.portal;
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900">
            Student Attendance Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Read-only attendance summary and daily log. Formula: (Present + Late) /
            (Present + Absent + Late) &times; 100 (On Leave excluded).
          </p>
        </div>

        {students.length === 0 ? (
          <div className="rounded-md border border-slate-200 bg-white p-10 text-center space-y-2 shadow-sm">
            <CalendarCheck className="h-8 w-8 text-slate-300 mx-auto" />
            <p className="font-display text-base font-bold text-navy-900">
              No linked student attendance found
            </p>
            <p className="text-sm text-slate-500">
              Attendance summaries will appear once your profile or linked ward is
              enrolled and marked.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {students.map((stu) => (
              <div
                key={stu.studentId}
                className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-navy-900">
                      {stu.fullName}{" "}
                      <span className="text-sm font-normal text-slate-500 tabular-nums">
                        ({stu.admissionNumber})
                      </span>
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {stu.branchLabel} &bull; Batch: {stu.batchLabel}
                    </p>
                  </div>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/erp/students/${stu.studentId}`}>
                      Open Student Profile
                    </Link>
                  </Button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div className="rounded border border-slate-200 bg-slate-50 p-3">
                    <span className="text-slate-500 block">Attendance %</span>
                    <strong className="text-lg text-navy-900 tabular-nums">
                      {formatAttendancePercentage(stu.summary.attendancePercentage)}
                    </strong>
                  </div>
                  <div className="rounded border border-emerald-200 bg-emerald-50/70 p-3">
                    <span className="text-emerald-700 block">Present</span>
                    <strong className="text-lg text-emerald-800 tabular-nums">
                      {stu.summary.present}
                    </strong>
                  </div>
                  <div className="rounded border border-red-200 bg-red-50/70 p-3">
                    <span className="text-red-700 block">Absent</span>
                    <strong className="text-lg text-red-800 tabular-nums">
                      {stu.summary.absent}
                    </strong>
                  </div>
                  <div className="rounded border border-amber-200 bg-amber-50/70 p-3">
                    <span className="text-amber-800 block">Late</span>
                    <strong className="text-lg text-amber-900 tabular-nums">
                      {stu.summary.late}
                    </strong>
                  </div>
                  <div className="rounded border border-slate-200 bg-slate-100/70 p-3">
                    <span className="text-slate-600 block">On Leave</span>
                    <strong className="text-lg text-navy-900 tabular-nums">
                      {stu.summary.onLeave}
                    </strong>
                  </div>
                </div>

                {stu.monthlySummaries.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-500">
                      Monthly Summary
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                          <tr>
                            <th className="px-3 py-2">Month</th>
                            <th className="px-3 py-2">Present</th>
                            <th className="px-3 py-2">Late</th>
                            <th className="px-3 py-2">Absent</th>
                            <th className="px-3 py-2">On Leave</th>
                            <th className="px-3 py-2 text-right">Attendance %</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {stu.monthlySummaries.map((m) => (
                            <tr key={m.month}>
                              <td className="px-3 py-2 font-medium tabular-nums">
                                {m.month}
                              </td>
                              <td className="px-3 py-2 tabular-nums">{m.summary.present}</td>
                              <td className="px-3 py-2 tabular-nums">{m.summary.late}</td>
                              <td className="px-3 py-2 tabular-nums">{m.summary.absent}</td>
                              <td className="px-3 py-2 tabular-nums">{m.summary.onLeave}</td>
                              <td className="px-3 py-2 text-right font-semibold tabular-nums">
                                {formatAttendancePercentage(
                                  m.summary.attendancePercentage
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {stu.records.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No attendance records have been recorded yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Batch</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">Remarks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stu.records.slice(0, 30).map((rec) => (
                          <tr key={rec.id}>
                            <td className="px-3 py-2 tabular-nums font-medium">
                              {rec.attendanceDate}
                            </td>
                            <td className="px-3 py-2">{rec.batchLabel}</td>
                            <td className="px-3 py-2">
                              <AttendanceStatusBadge status={rec.status} />
                            </td>
                            <td className="px-3 py-2 text-xs text-slate-600">
                              {rec.remarks ?? "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const todayIso = getTodayIsoInKolkata();

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900">
            Attendance Dashboard
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Daily batch attendance overview for{" "}
            <strong className="text-navy-900 tabular-nums">
              {data.targetDateStr}
            </strong>
            . Formula: (Present + Late) / (Present + Absent + Late) &times; 100
            (On Leave excluded).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <form method="GET" action="/erp/attendance" className="flex items-center gap-2">
            <Input
              name="date"
              type="date"
              max={todayIso}
              aria-label="Select attendance summary date"
              defaultValue={data.targetDateStr}
              className="w-40 h-9"
            />
            <Button type="submit" variant="outline" size="sm">
              View Date
            </Button>
          </form>

          {data.caps.canMarkAttendance && (
            <Button asChild variant="accent" size="sm">
              <Link href={`/erp/attendance/mark?date=${data.targetDateStr}`}>
                <CalendarCheck className="h-4 w-4" />
                Mark Attendance
              </Link>
            </Button>
          )}
        </div>
      </div>

      <AttendanceSubNav canMark={data.caps.canMarkAttendance} />

      {/* Daily KPI Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-xs text-slate-500 block">Expected Students</span>
          <strong className="text-2xl font-display text-navy-900 tabular-nums">
            {data.totalExpected}
          </strong>
          <span className="text-[11px] text-slate-500 block mt-0.5 tabular-nums">
            {data.overallSummary.totalMarked} marked on {data.targetDateStr}
          </span>
        </div>
        <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <span className="text-xs text-emerald-700 block">Present</span>
          <strong className="text-2xl font-display text-emerald-800 tabular-nums">
            {data.overallSummary.present}
          </strong>
        </div>
        <div className="rounded-md border border-red-200 bg-red-50/70 p-4 shadow-sm">
          <span className="text-xs text-red-700 block">Absent</span>
          <strong className="text-2xl font-display text-red-800 tabular-nums">
            {data.overallSummary.absent}
          </strong>
        </div>
        <div className="rounded-md border border-amber-200 bg-amber-50/70 p-4 shadow-sm">
          <span className="text-xs text-amber-800 block">Late</span>
          <strong className="text-2xl font-display text-amber-900 tabular-nums">
            {data.overallSummary.late}
          </strong>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 p-4 shadow-sm">
          <span className="text-xs text-slate-600 block">On Leave</span>
          <strong className="text-2xl font-display text-navy-900 tabular-nums">
            {data.overallSummary.onLeave}
          </strong>
        </div>
        <div className="rounded-md border border-royal-600/20 bg-royal-50/70 p-4 shadow-sm">
          <span className="text-xs text-royal-700 block">Attendance %</span>
          <strong className="text-2xl font-display text-navy-900 tabular-nums">
            {formatAttendancePercentage(data.overallSummary.attendancePercentage)}
          </strong>
        </div>
      </div>

      {/* Batch-wise Attendance Summary */}
      <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-navy-900 flex items-center gap-2">
            <Layers className="h-4 w-4 text-navy-900" />
            Batch-wise Summary ({data.targetDateStr})
          </h2>
          <Button asChild variant="outline" size="sm">
            <Link href={`/erp/attendance/register?date=${data.targetDateStr}`}>
              <ClipboardList className="h-4 w-4" />
              Open Register
            </Link>
          </Button>
        </div>

        {data.batchSummaries.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Layers className="h-8 w-8 text-slate-300 mx-auto" />
            <p className="font-display text-base font-bold text-navy-900">
              No active batches in your authorized scope
            </p>
            <p className="text-sm text-slate-500">
              {data.caps.requiresFacultyBatchFilter
                ? "You have no active batch assignments yet."
                : "Create or activate batches to track daily attendance."}
            </p>
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Batch</th>
                <th className="px-4 py-3">Branch &amp; Course</th>
                <th className="px-4 py-3">Expected</th>
                <th className="px-4 py-3">Present</th>
                <th className="px-4 py-3">Late</th>
                <th className="px-4 py-3">Absent</th>
                <th className="px-4 py-3">Leave</th>
                <th className="px-4 py-3">Attendance %</th>
                <th className="px-4 py-3">Session</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.batchSummaries.map((b) => (
                <tr key={b.batchId} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <Link
                      href={`/erp/batches/${b.batchId}`}
                      className="font-semibold text-navy-900 hover:text-royal-600"
                    >
                      {b.code} — {b.name}
                    </Link>
                    <div className="text-xs text-slate-500">{b.shift}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <div className="font-medium">{b.branchCode}</div>
                    <div className="text-slate-500">
                      {b.courseCode} ({b.academicYearCode})
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums">{b.expectedStudents}</td>
                  <td className="px-4 py-3 tabular-nums text-emerald-700 font-medium">
                    {b.summary.present}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-amber-800">
                    {b.summary.late}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-red-700">
                    {b.summary.absent}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-600">
                    {b.summary.onLeave}
                  </td>
                  <td className="px-4 py-3 tabular-nums font-semibold text-navy-900">
                    {formatAttendancePercentage(b.summary.attendancePercentage)}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {b.sessionMarked ? (
                      <div>
                        <Badge
                          variant="neutral"
                          className="border-emerald-200 bg-emerald-50 text-emerald-700"
                        >
                          Marked
                        </Badge>
                        {b.markedByName && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            by {b.markedByName}
                          </div>
                        )}
                      </div>
                    ) : (
                      <Badge variant="neutral">Pending</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {data.caps.canMarkAttendance ? (
                      <Button asChild variant="outline" size="sm">
                        <Link
                          href={`/erp/attendance/mark?batchId=${b.batchId}&date=${data.targetDateStr}`}
                        >
                          {b.sessionMarked ? "Open Roster" : "Mark Roll Call"}
                        </Link>
                      </Button>
                    ) : (
                      <Button asChild variant="outline" size="sm">
                        <Link
                          href={`/erp/attendance/register?batchId=${b.batchId}&date=${data.targetDateStr}`}
                        >
                          View Register
                        </Link>
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Branch-wise Summary + Recent Corrections */}
      <div className="grid gap-6 lg:grid-cols-2">
        {data.branchSummaries.length > 0 && (
          <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <h2 className="font-display text-base font-bold text-navy-900">
              Branch-wise Summary ({data.targetDateStr})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Branch</th>
                    <th className="px-3 py-2">Expected</th>
                    <th className="px-3 py-2">Present</th>
                    <th className="px-3 py-2">Absent</th>
                    <th className="px-3 py-2 text-right">%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.branchSummaries.map((br) => (
                    <tr key={br.branchId}>
                      <td className="px-3 py-2 font-medium text-navy-900">
                        {br.code} — {br.name}
                      </td>
                      <td className="px-3 py-2 tabular-nums">{br.expectedStudents}</td>
                      <td className="px-3 py-2 tabular-nums text-emerald-700">
                        {br.summary.present}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-red-700">
                        {br.summary.absent}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">
                        {formatAttendancePercentage(br.summary.attendancePercentage)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h2 className="font-display text-base font-bold text-navy-900 flex items-center gap-2">
            <Clock className="h-4 w-4 text-navy-900" />
            Recent Attendance Corrections
          </h2>
          {data.recentCorrections.length === 0 ? (
            <p className="text-sm text-slate-500">
              No attendance corrections have been recorded within your scope.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {data.recentCorrections.map((c) => (
                <div key={c.id} className="py-2.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/erp/attendance/${c.attendanceRecordId}`}
                      className="font-semibold text-navy-900 hover:text-royal-600"
                    >
                      {c.attendanceRecord.student.user.fullName} (
                      {c.attendanceRecord.student.admissionNumber})
                    </Link>
                    <span className="text-slate-500 tabular-nums">
                      {c.attendanceRecord.attendanceDate.toISOString().slice(0, 10)}
                    </span>
                  </div>
                  <div className="text-slate-600">
                    {c.attendanceRecord.batch.code}:{" "}
                    <strong>{c.previousStatus}</strong> &rarr;{" "}
                    <strong>{c.newStatus}</strong> &bull; By{" "}
                    {c.correctedBy.fullName}
                  </div>
                  <div className="text-slate-500">Reason: {c.reason}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
