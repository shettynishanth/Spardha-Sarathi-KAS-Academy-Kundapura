import { NextResponse } from "next/server";
import type { StudentStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { recordAuditLog } from "@/lib/audit/logger";
import { validateOptionalUuidParam } from "@/lib/validations/ids";
import {
  buildStudentWhereClause,
  resolveStudentProfileAccessMode,
} from "@/lib/services/students";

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
    const ctx = await requireApiPermission(PERMISSIONS.STUDENTS_VIEW);

    // Block students/parents from bulk CSV export endpoint
    const isStaffActor = ctx.roles.some((r) => r !== "STUDENT" && r !== "PARENT");
    if (!isStaffActor) {
      return NextResponse.json(
        { ok: false, error: { message: "Forbidden: bulk export is restricted to staff." } },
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

    const invalidResponse = (message: string) =>
      NextResponse.json(
        { ok: false, error: { message } },
        { status: 400, headers: NO_STORE_HEADERS }
      );

    if (!branchCheck.ok) return invalidResponse(branchCheck.message);
    if (!courseCheck.ok) return invalidResponse(courseCheck.message);
    if (!batchCheck.ok) return invalidResponse(batchCheck.message);
    if (!yearCheck.ok) return invalidResponse(yearCheck.message);

    const where = buildStudentWhereClause(ctx, {
      search: searchParams.get("search") ?? undefined,
      branchId: branchCheck.value,
      courseId: courseCheck.value,
      batchId: batchCheck.value,
      academicYearId: yearCheck.value,
      status: (searchParams.get("status") as StudentStatus | "ALL") ?? "ALL",
    });

    const accessMode = resolveStudentProfileAccessMode(ctx);
    const students = await prisma.student.findMany({
      where,
      orderBy: { admissionNumber: "asc" },
      take: 2000,
      select: {
        admissionNumber: true,
        phone: true,
        admissionDate: true,
        academicStatus: true,
        city: true,
        state: true,
        user: { select: { fullName: true, email: true } },
        branch: { select: { code: true, name: true } },
        course: { select: { title: true } },
        batch: { select: { name: true } },
        academicYear: { select: { code: true } },
      },
    });

    const headers =
      accessMode === "FULL"
        ? [
            "Admission Number",
            "Full Name",
            "Email",
            "Phone",
            "Branch",
            "Academic Year",
            "Course",
            "Batch",
            "City",
            "State",
            "Admission Date",
            "Status",
          ]
        : [
            "Admission Number",
            "Full Name",
            "Branch",
            "Course",
            "Batch",
            "Status",
          ];

    const rows = students.map((s) => {
      const cols =
        accessMode === "FULL"
          ? [
              s.admissionNumber,
              s.user.fullName,
              s.user.email,
              s.phone ?? "",
              s.branch.code,
              s.academicYear?.code ?? "",
              s.course?.title ?? "",
              s.batch?.name ?? "",
              s.city ?? "",
              s.state ?? "",
              s.admissionDate.toISOString().slice(0, 10),
              s.academicStatus,
            ]
          : [
              s.admissionNumber,
              s.user.fullName,
              s.branch.code,
              s.course?.title ?? "",
              s.batch?.name ?? "",
              s.academicStatus,
            ];
      return cols.map(escapeCsvCell).join(",");
    });

    const csv = [headers.map(escapeCsvCell).join(","), ...rows].join("\n");

    const auditBranchId =
      branchCheck.value ??
      (!ctx.isGlobalScope && ctx.allowedBranchIds.length === 1
        ? ctx.allowedBranchIds[0]
        : null);

    await recordAuditLog({
      ctx,
      branchId: auditBranchId,
      action: "STUDENTS_EXPORTED",
      entityType: "Student",
      metadata: { exportedCount: students.length, accessMode },
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="students-export-${new Date().toISOString().slice(0, 10)}.csv"`,
        ...NO_STORE_HEADERS,
      },
    });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { ok: false, error: { message: err.message } },
        { status: err.statusCode, headers: NO_STORE_HEADERS }
      );
    }
    console.error("Student export error:", err);
    return NextResponse.json(
      { ok: false, error: { message: "Export failed." } },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
