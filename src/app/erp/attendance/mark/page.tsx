import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import {
  getAttendanceSelectableOptions,
  getDailyBatchMarkingRoster,
} from "@/lib/services/attendance";
import { resolveAttendanceActorCapabilities } from "@/lib/services/attendance-scope";
import { getTodayIsoInKolkata } from "@/lib/validations/stage4c";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { AttendanceSubNav } from "@/components/erp/attendance/AttendanceSubNav";
import { DailyAttendanceMarker } from "@/components/erp/attendance/DailyAttendanceMarker";

interface MarkAttendancePageProps {
  searchParams: Promise<{ batchId?: string; date?: string }>;
}

export default async function MarkAttendancePage({
  searchParams,
}: MarkAttendancePageProps) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.ATTENDANCE_MARK);
    const caps = resolveAttendanceActorCapabilities(ctx);
    if (!caps.canMarkAttendance) {
      throw new AuthorizationError(
        "Forbidden: attendance marking is restricted to authorized staff and faculty.",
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
  const todayIso = getTodayIsoInKolkata();
  const requestedDate = sp.date?.trim() || todayIso;

  let options;
  let rosterResult: Awaited<ReturnType<typeof getDailyBatchMarkingRoster>> | null =
    null;

  try {
    options = await getAttendanceSelectableOptions(ctx, { activeOnly: true });
    if (sp.batchId) {
      rosterResult = await getDailyBatchMarkingRoster(
        ctx,
        sp.batchId,
        requestedDate
      );
    }
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  if (rosterResult && rosterResult.status === "FORBIDDEN") {
    return (
      <ForbiddenView
        title="Batch Attendance Access Denied"
        message={rosterResult.reason}
      />
    );
  }

  const selectableBatches = options.batches.map((b) => ({
    id: b.id,
    branchId: b.branchId,
    courseId: b.courseId,
    academicYearId: b.academicYearId,
    code: b.code,
    name: b.name,
    shift: b.shift,
    branchCode: b.branch.code,
    courseCode: b.course.code,
    academicYearCode: b.academicYear.code,
    ayStartIso: b.academicYear.startDate.toISOString().slice(0, 10),
    ayEndIso: b.academicYear.endDate.toISOString().slice(0, 10),
  }));

  const selectedBatch =
    rosterResult && rosterResult.status === "OK"
      ? {
          id: rosterResult.batch.id,
          branchId: rosterResult.batch.branchId,
          courseId: rosterResult.batch.courseId,
          academicYearId: rosterResult.batch.academicYearId,
          code: rosterResult.batch.code,
          name: rosterResult.batch.name,
          shift: rosterResult.batch.shift,
          branchCode: rosterResult.batch.branch.code,
          courseCode: rosterResult.batch.course.code,
          academicYearCode: rosterResult.batch.academicYear.code,
          ayStartIso: rosterResult.batch.academicYear.startDate
            .toISOString()
            .slice(0, 10),
          ayEndIso: rosterResult.batch.academicYear.endDate
            .toISOString()
            .slice(0, 10),
        }
      : null;

  const rosterError =
    rosterResult && rosterResult.status !== "OK" ? rosterResult.reason : null;

  const caps = resolveAttendanceActorCapabilities(ctx);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/erp/attendance"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-navy-900 mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Attendance Dashboard
        </Link>
        <h1 className="font-display text-2xl font-bold text-navy-900">
          Daily Batch Attendance Marking
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Select branch, academic session, course, batch cohort, and attendance date to
          load eligible enrolled students.
        </p>
      </div>

      <AttendanceSubNav canMark={caps.canMarkAttendance} />

      <DailyAttendanceMarker
        branches={options.branches}
        academicYears={options.academicYears.map((y) => ({
          id: y.id,
          code: y.code,
          name: y.name,
          isCurrent: y.isCurrent,
        }))}
        courses={options.courses.map((c) => ({
          id: c.id,
          code: c.code,
          title: c.title,
        }))}
        batches={selectableBatches}
        selectedBatch={selectedBatch}
        attendanceDateStr={
          rosterResult && rosterResult.status === "OK"
            ? rosterResult.attendanceDateStr
            : requestedDate
        }
        todayIso={todayIso}
        roster={
          rosterResult && rosterResult.status === "OK" ? rosterResult.roster : []
        }
        rosterError={rosterError}
        sessionMeta={
          rosterResult && rosterResult.status === "OK" && rosterResult.session
            ? {
                markedByName: rosterResult.session.markedByUser.fullName,
                lastModifiedByName:
                  rosterResult.session.lastModifiedByUser?.fullName ?? null,
                lastModifiedAtIso: rosterResult.session.lastModifiedAt
                  ? rosterResult.session.lastModifiedAt.toISOString()
                  : null,
              }
            : null
        }
        canManageCorrections={caps.canManageCorrections}
      />
    </div>
  );
}
