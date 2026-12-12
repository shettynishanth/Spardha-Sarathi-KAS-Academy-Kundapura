import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, History, Shield, User } from "lucide-react";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { getAuthorizedAttendanceRecordDetail } from "@/lib/services/attendance";
import { resolveAttendanceActorCapabilities } from "@/lib/services/attendance-scope";
import { isValidUuid } from "@/lib/validations/ids";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { AttendanceCorrectionForm } from "@/components/erp/attendance/AttendanceCorrectionForm";
import { AttendanceStatusBadge } from "@/components/erp/attendance/AttendanceStatusBadge";
import { AttendanceSubNav } from "@/components/erp/attendance/AttendanceSubNav";
import { Button } from "@/components/ui/button";

export default async function AttendanceRecordDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.ATTENDANCE_VIEW);
    const caps = resolveAttendanceActorCapabilities(ctx);
    if (!caps.canViewStaffAttendance) {
      throw new AuthorizationError(
        "Forbidden: attendance record inspection is restricted to authorized staff.",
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

  const { id } = await params;
  if (!isValidUuid(id)) {
    notFound();
  }

  let result;
  try {
    result = await getAuthorizedAttendanceRecordDetail(ctx, id);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  if (result.status === "NOT_FOUND") {
    notFound();
  }
  if (result.status === "FORBIDDEN") {
    return (
      <ForbiddenView
        title="Attendance Access Denied"
        message="You are not authorized to view or modify attendance records outside your branch or assigned batch scope."
      />
    );
  }

  const { record, auditLogs, canManageCorrections } = result;
  const dateIso = record.attendanceDate.toISOString().slice(0, 10);
  const caps = resolveAttendanceActorCapabilities(ctx);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div>
          <Link
            href="/erp/attendance/register"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-navy-900 mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Attendance Register
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold text-navy-900">
              {record.student.user.fullName}
            </h1>
            <AttendanceStatusBadge status={record.status} />
          </div>
          <p className="text-sm text-slate-600 mt-1 tabular-nums">
            {record.student.admissionNumber} &bull; {dateIso} &bull;{" "}
            {record.batch.code} — {record.batch.name}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild variant="outline" size="sm">
            <Link href={`/erp/students/${record.studentId}`}>
              <User className="h-4 w-4" />
              Student Profile
            </Link>
          </Button>
          {canManageCorrections && (
            <AttendanceCorrectionForm
              recordId={record.id}
              studentName={record.student.user.fullName}
              admissionNumber={record.student.admissionNumber}
              attendanceDateStr={dateIso}
              currentStatus={record.status}
              currentRemarks={record.remarks}
            />
          )}
        </div>
      </div>

      <AttendanceSubNav canMark={caps.canMarkAttendance} />

      {/* Attendance Snapshot */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-500">
            Attendance Details
          </h2>
          <dl className="grid gap-3 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Attendance Date</dt>
              <dd className="font-semibold text-navy-900 tabular-nums">{dateIso}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Current Status</dt>
              <dd className="mt-0.5">
                <AttendanceStatusBadge status={record.status} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Branch</dt>
              <dd className="font-medium text-navy-900">
                {record.branch.code} — {record.branch.name}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Academic Year</dt>
              <dd className="font-medium text-navy-900">
                {record.academicYear.code}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Course</dt>
              <dd className="font-medium text-navy-900">
                {record.course.code} — {record.course.title}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Batch</dt>
              <dd className="font-medium text-navy-900">
                <Link
                  href={`/erp/batches/${record.batchId}`}
                  className="hover:text-royal-600"
                >
                  {record.batch.code} — {record.batch.name} ({record.batch.shift})
                </Link>
              </dd>
            </div>
          </dl>
          {record.remarks && (
            <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <strong className="text-navy-900">Remarks:</strong> {record.remarks}
            </div>
          )}
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-500">
            Marking &amp; Modification Provenance
          </h2>
          <dl className="grid gap-3 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Originally Marked By</dt>
              <dd className="font-medium text-navy-900">
                {record.markedByUser.fullName}{" "}
                <span className="text-xs text-slate-500">
                  ({record.markedByUser.email})
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Recorded At</dt>
              <dd className="text-xs text-slate-700 tabular-nums">
                {record.createdAt.toISOString().replace("T", " ").slice(0, 19)} UTC
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Last Modified By</dt>
              <dd className="font-medium text-navy-900">
                {record.lastModifiedByUser
                  ? `${record.lastModifiedByUser.fullName} (${record.lastModifiedByUser.email})`
                  : "Unmodified since original mark"}
              </dd>
            </div>
            {record.lastCorrectionReason && (
              <div>
                <dt className="text-xs text-slate-500">Latest Correction Reason</dt>
                <dd className="text-xs text-slate-700">
                  {record.lastCorrectionReason}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      {/* Immutable Correction History */}
      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <h2 className="font-display text-base font-bold text-navy-900 flex items-center gap-2">
          <History className="h-4 w-4 text-navy-900" />
          Immutable Correction History ({record.correctionHistory.length})
        </h2>

        {record.correctionHistory.length === 0 ? (
          <p className="text-sm text-slate-500">
            No post-mark corrections have been applied to this record.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Corrected At</th>
                  <th className="px-3 py-2.5">Previous Status</th>
                  <th className="px-3 py-2.5">New Status</th>
                  <th className="px-3 py-2.5">Remarks Change</th>
                  <th className="px-3 py-2.5">Reason</th>
                  <th className="px-3 py-2.5">Corrected By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {record.correctionHistory.map((h) => (
                  <tr key={h.id}>
                    <td className="px-3 py-2.5 tabular-nums text-slate-700">
                      {h.correctedAt.toISOString().replace("T", " ").slice(0, 19)} UTC
                    </td>
                    <td className="px-3 py-2.5">
                      <AttendanceStatusBadge status={h.previousStatus} />
                    </td>
                    <td className="px-3 py-2.5">
                      <AttendanceStatusBadge status={h.newStatus} />
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">
                      {h.previousRemarks ?? "—"} &rarr; {h.newRemarks ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-navy-900 font-medium">
                      {h.reason}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-700">
                      {h.correctedBy.fullName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Audit Trail */}
      {auditLogs.length > 0 && (
        <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-3">
          <h2 className="font-display text-base font-bold text-navy-900 flex items-center gap-2">
            <Shield className="h-4 w-4 text-navy-900" />
            Security Audit Trail
          </h2>
          <div className="divide-y divide-slate-100 text-xs">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="py-2 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-semibold text-navy-900">{log.action}</span>
                  {log.actorEmail && (
                    <span className="text-slate-500"> &bull; by {log.actorEmail}</span>
                  )}
                </div>
                <span className="text-slate-500 tabular-nums">
                  {log.createdAt.toISOString().replace("T", " ").slice(0, 19)} UTC
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
