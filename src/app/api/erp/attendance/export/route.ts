import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { recordAuditLog } from "@/lib/audit/logger";
import { validateOptionalUuidParam } from "@/lib/validations/ids";
import { getAuthorizedFacultyBatchIds } from "@/lib/services/attendance";
import {
  buildAttendanceRecordWhereClause,
  resolveAttendanceActorCapabilities,
} from "@/lib/services/attendance-scope";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

function escapeCsvCell(value: string | null | undefined): string {
  const str = String(value ?? "");
  // Prevent CSV formula injection in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function GET(request: Request) {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.ATTENDANCE_VIEW);
    const caps = resolveAttendanceActorCapabilities(ctx);

    if (!caps.canViewStaffAttendance) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            message: "Forbidden: attendance register export is restricted to authorized staff.",
          },
        },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const { searchParams } = new URL(request.url);
    const branchCheck = validateOptionalUuidParam(searchParams.get("branchId"), "branchId");
    const courseCheck = validateOptionalUuidParam(searchParams.get("courseId"), "courseId");
    const batchCheck = validateOptionalUuidParam(searchParams.get("batchId"), "batchId");
    const yearCheck = validateOptionalUuidParam(
      searchParams.get("academicYearId"),
      "academicYearId"
    );
    const studentCheck = validateOptionalUuidParam(
      searchParams.get("studentId"),
      "studentId"
    );

    const invalidResponse = (message: string) =>
      NextResponse.json(
        { ok: false, error: { message } },
        { status: 400, headers: NO_STORE_HEADERS }
      );

    if (!branchCheck.ok) return invalidResponse(branchCheck.message);
    if (!courseCheck.ok) return invalidResponse(courseCheck.message);
    if (!batchCheck.ok) return invalidResponse(batchCheck.message);
    if (!yearCheck.ok) return invalidResponse(yearCheck.message);
    if (!studentCheck.ok) return invalidResponse(studentCheck.message);

    const assignedBatchIds = caps.requiresFacultyBatchFilter
      ? await getAuthorizedFacultyBatchIds(ctx)
      : null;

    const where = buildAttendanceRecordWhereClause(
      ctx,
      {
        search: searchParams.get("search") ?? undefined,
        branchId: branchCheck.value,
        courseId: courseCheck.value,
        batchId: batchCheck.value,
        academicYearId: yearCheck.value,
        studentId: studentCheck.value,
        status: searchParams.get("status") ?? undefined,
        date: searchParams.get("date") ?? undefined,
        dateFrom: searchParams.get("dateFrom") ?? undefined,
        dateTo: searchParams.get("dateTo") ?? undefined,
      },
      assignedBatchIds
    );

    const records = await prisma.attendanceRecord.findMany({
      where,
      orderBy: [{ attendanceDate: "desc" }, { student: { admissionNumber: "asc" } }],
      take: 3000,
      select: {
        attendanceDate: true,
        status: true,
        remarks: true,
        lastCorrectionReason: true,
        lastModifiedAt: true,
        student: {
          select: {
            admissionNumber: true,
            user: { select: { fullName: true } },
          },
        },
        branch: { select: { code: true, name: true } },
        academicYear: { select: { code: true } },
        course: { select: { code: true, title: true } },
        batch: { select: { code: true, name: true } },
        markedByUser: { select: { fullName: true } },
        lastModifiedByUser: { select: { fullName: true } },
      },
    });

    const headers = [
      "Attendance Date",
      "Admission Number",
      "Student Name",
      "Branch",
      "Academic Year",
      "Course",
      "Batch",
      "Status",
      "Remarks",
      "Marked By",
      "Last Modified By",
      "Last Correction Reason",
    ];

    const rows = records.map((r) => [
      r.attendanceDate.toISOString().slice(0, 10),
      r.student.admissionNumber,
      r.student.user.fullName,
      `${r.branch.code} - ${r.branch.name}`,
      r.academicYear.code,
      `${r.course.code} - ${r.course.title}`,
      `${r.batch.code} - ${r.batch.name}`,
      r.status,
      r.remarks ?? "",
      r.markedByUser.fullName,
      r.lastModifiedByUser?.fullName ?? "",
      r.lastCorrectionReason ?? "",
    ]);

    const csvContent = [
      headers.map(escapeCsvCell).join(","),
      ...rows.map((cols) => cols.map(escapeCsvCell).join(",")),
    ].join("\r\n");

    await recordAuditLog({
      ctx,
      branchId: branchCheck.value ?? null,
      action: "ATTENDANCE_EXPORTED",
      entityType: "AttendanceRecord",
      entityId: null,
      metadata: {
        exportedCount: records.length,
        branchId: branchCheck.value ?? "ALL",
        batchId: batchCheck.value ?? "ALL",
      },
    });

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        ...NO_STORE_HEADERS,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="attendance-register-${new Date()
          .toISOString()
          .slice(0, 10)}.csv"`,
      },
    });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { ok: false, error: { message: err.message } },
        { status: err.statusCode, headers: NO_STORE_HEADERS }
      );
    }
    return NextResponse.json(
      { ok: false, error: { message: "Unable to export attendance records." } },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
