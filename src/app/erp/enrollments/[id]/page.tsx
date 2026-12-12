import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Layers, Shield, User } from "lucide-react";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { hasNonPortalPermission } from "@/lib/auth/scope";
import { getAuthorizedEnrollmentDetail } from "@/lib/services/enrollments";
import { formatEnrollmentRef } from "@/lib/services/enrollment-scope";
import { isValidUuid } from "@/lib/validations/ids";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { EnrollmentActionDialogs } from "@/components/erp/enrollments/EnrollmentActionDialogs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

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

export default async function EnrollmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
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

  const { id } = await params;
  if (!isValidUuid(id)) {
    notFound();
  }

  let result;
  try {
    result = await getAuthorizedEnrollmentDetail(ctx, id);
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
        title="Enrollment Access Denied"
        message="You are not authorized to inspect enrollments outside your assigned branch scope."
      />
    );
  }

  const { record, batchActiveCount, eligibleBatches, auditLogs, canManage } =
    result;
  const effFromIso = record.effectiveFrom.toISOString().slice(0, 10);
  const effToIso = record.effectiveTo
    ? record.effectiveTo.toISOString().slice(0, 10)
    : null;
  const refCode = formatEnrollmentRef(record.effectiveFrom.toISOString(), record.id);

  // Derive student's active batch & active row across full history (in case viewing an older row)
  const activeHistoryRow =
    record.student.enrollmentHistory.find((h) => h.isCurrent) ?? null;
  const currentBatchFromEligible = record.student.batchId
    ? eligibleBatches.find((b) => b.id === record.student.batchId) ?? null
    : null;

  const activeBatchSummary =
    record.student.batchId && currentBatchFromEligible
      ? {
          id: currentBatchFromEligible.id,
          code: currentBatchFromEligible.code,
          name: currentBatchFromEligible.name,
          shift: currentBatchFromEligible.shift,
          activeCount: currentBatchFromEligible._count.students,
          maxCapacity: currentBatchFromEligible.maxCapacity,
        }
      : record.student.batchId && record.batch && record.student.batchId === record.batchId
        ? {
            id: record.batch.id,
            code: record.batch.code,
            name: record.batch.name,
            shift: record.batch.shift,
            activeCount: batchActiveCount,
            maxCapacity: record.batch.maxCapacity,
          }
        : record.student.batchId && activeHistoryRow?.batch
          ? {
              id: record.student.batchId,
              code: activeHistoryRow.batch.code,
              name: activeHistoryRow.batch.name,
              shift: "ACTIVE",
            }
          : null;

  const serializedEligibleBatches = eligibleBatches.map((b) => ({
    id: b.id,
    code: b.code,
    name: b.name,
    shift: b.shift,
    maxCapacity: b.maxCapacity,
    activeStudentCount: b._count.students,
    branchCode: b.branch.code,
    branchName: b.branch.name,
    courseCode: b.course.code,
    courseTitle: b.course.title,
    academicYearCode: b.academicYear.code,
  }));

  const currentCourseLabel = activeHistoryRow?.course
    ? `${activeHistoryRow.course.code} — ${activeHistoryRow.course.title}`
    : record.course
      ? `${record.course.code} — ${record.course.title}`
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div>
          <Link
            href="/erp/enrollments"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-navy-900 mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Enrollments
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold text-navy-900 tabular-nums">
              {refCode}
            </h1>
            <Badge
              variant="neutral"
              className={getStatusBadgeClass(record.status, record.isCurrent)}
            >
              {record.status}
            </Badge>
            {record.isCurrent && (
              <Badge variant="navyOutline">Active Pointer</Badge>
            )}
          </div>

          <p className="text-sm text-slate-600 mt-1">
            {record.student.user.fullName} ({record.student.admissionNumber}) &bull;{" "}
            {record.branch.code} — {record.branch.name}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild variant="outline" size="sm">
            <Link href={`/erp/students/${record.studentId}`}>
              <User className="h-4 w-4" />
              Student Profile
            </Link>
          </Button>

          {canManage && !record.student.batchId && (
            <Button asChild variant="accent" size="sm">
              <Link
                href={`/erp/enrollments/new?studentId=${record.studentId}&branchId=${record.branchId}`}
              >
                Re-Enroll Student
              </Link>
            </Button>
          )}

          <EnrollmentActionDialogs
            studentId={record.studentId}
            studentName={record.student.user.fullName}
            admissionNumber={record.student.admissionNumber}
            academicStatus={record.student.academicStatus}
            currentBatch={activeBatchSummary}
            currentCourseLabel={currentCourseLabel}
            currentEffectiveFrom={
              activeHistoryRow
                ? activeHistoryRow.effectiveFrom.toISOString().slice(0, 10)
                : effFromIso
            }
            hasActiveEnrollmentRow={activeHistoryRow !== null}
            isWithdrawn={record.status === "WITHDRAWN" && !activeHistoryRow && !record.student.batchId}
            eligibleBatches={serializedEligibleBatches}
            canManage={canManage}
          />
        </div>
      </div>

      {/* Record Snapshot */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-500">
            Enrollment Record Details
          </h2>
          <dl className="grid gap-2.5 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Student</dt>
              <dd className="font-semibold text-navy-900">
                <Link
                  href={`/erp/students/${record.studentId}`}
                  className="hover:text-royal-600"
                >
                  {record.student.user.fullName}
                </Link>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Admission Number</dt>
              <dd className="font-medium text-navy-900 tabular-nums">
                {record.student.admissionNumber}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Student Status</dt>
              <dd className="font-medium text-navy-900">
                {record.student.academicStatus}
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
                {record.academicYear
                  ? `${record.academicYear.code} — ${record.academicYear.name}`
                  : "Not assigned"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Course</dt>
              <dd className="font-medium text-navy-900">
                {record.course ? (
                  <Link
                    href={`/erp/courses/${record.course.id}`}
                    className="hover:text-royal-600"
                  >
                    {record.course.code} — {record.course.title}
                  </Link>
                ) : (
                  "Not assigned"
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Effective From</dt>
              <dd className="font-medium text-navy-900 tabular-nums">{effFromIso}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Effective To</dt>
              <dd className="font-medium text-navy-900 tabular-nums">
                {effToIso ?? "Present"}
              </dd>
            </div>
          </dl>
          {record.notes && (
            <div className="rounded bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
              <span className="font-semibold text-navy-900">Notes: </span>
              {record.notes}
            </div>
          )}
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
            <Layers className="h-4 w-4 text-navy-900" />
            Assigned Batch &amp; Seat Utilization
          </h2>
          {record.batch ? (
            <div className="space-y-3 text-sm">
              <div>
                <Link
                  href={`/erp/batches/${record.batch.id}`}
                  className="text-base font-bold text-navy-900 hover:text-royal-600"
                >
                  {record.batch.code} — {record.batch.name}
                </Link>
                <div className="mt-1 flex flex-wrap gap-2">
                  <Badge variant="navyOutline">{record.batch.shift}</Badge>
                  <Badge
                    variant="neutral"
                    className={
                      record.batch.isActive
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 bg-slate-100 text-slate-600"
                    }
                  >
                    {record.batch.isActive ? "Active Batch" : "Archived Batch"}
                  </Badge>
                </div>
              </div>

              <div className="rounded-md bg-slate-50 border border-slate-200 p-3 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Current Active Seats Occupied</span>
                  <strong className="text-navy-900 tabular-nums">
                    {batchActiveCount} / {record.batch.maxCapacity}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Available Seats Remaining</span>
                  <strong className="text-navy-900 tabular-nums">
                    {Math.max(0, record.batch.maxCapacity - batchActiveCount)}
                  </strong>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              No batch cohort was attached to this enrollment history entry.
            </p>
          )}
        </div>
      </div>

      {/* Full Enrollment History Timeline */}
      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-navy-900">
            Student Enrollment History Timeline ({record.student.enrollmentHistory.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Effective From</th>
                <th className="px-3 py-2.5">Effective To</th>
                <th className="px-3 py-2.5">Branch</th>
                <th className="px-3 py-2.5">Session</th>
                <th className="px-3 py-2.5">Course</th>
                <th className="px-3 py-2.5">Batch</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {record.student.enrollmentHistory.map((h) => (
                <tr
                  key={h.id}
                  className={h.id === record.id ? "bg-royal-50/40" : "hover:bg-slate-50"}
                >
                  <td className="px-3 py-2.5 tabular-nums font-medium">
                    <Link
                      href={`/erp/enrollments/${h.id}`}
                      className="text-navy-900 hover:text-royal-600"
                    >
                      {h.effectiveFrom.toISOString().slice(0, 10)}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 tabular-nums text-slate-600">
                    {h.effectiveTo ? h.effectiveTo.toISOString().slice(0, 10) : "Present"}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {h.branch.code} — {h.branch.name}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {h.academicYear?.code ?? "—"}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {h.course ? `${h.course.code} — ${h.course.title}` : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {h.batch ? `${h.batch.code} — ${h.batch.name}` : "—"}
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge
                      variant="neutral"
                      className={getStatusBadgeClass(h.status, h.isCurrent)}
                    >
                      {h.status}
                    </Badge>
                  </td>
                  <td className="px-3 py-2.5 text-xs text-slate-600 max-w-xs">
                    {h.notes ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Activity */}
      {auditLogs.length > 0 && (
        <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-3">
          <h2 className="font-display text-base font-bold text-navy-900 flex items-center gap-2">
            <Shield className="h-4 w-4 text-navy-900" />
            Enrollment &amp; Student Audit Trail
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
