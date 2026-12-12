import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { hasNonPortalPermission, hasPermissionInContext } from "@/lib/auth/scope";
import { getAuthorizedBatchDetail } from "@/lib/services/academics";
import { isValidUuid } from "@/lib/validations/ids";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { BatchDetailTabs } from "@/components/erp/batches/BatchDetailTabs";

export default async function BatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.BATCHES_VIEW);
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
    result = await getAuthorizedBatchDetail(ctx, id);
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
        title="Batch Access Denied"
        message="You are not authorized to view batches outside your assigned branch scope."
      />
    );
  }

  const canManage = hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_MANAGE);
  const canViewCourses = hasPermissionInContext(ctx, PERMISSIONS.COURSES_VIEW);
  const canViewFaculty = hasNonPortalPermission(ctx, PERMISSIONS.FACULTY_VIEW);

  let branches: { id: string; code: string; name: string }[] = [];
  let courses: { id: string; code: string; title: string; vertical: string }[] = [];
  let academicYears: {
    id: string;
    code: string;
    name: string;
    startDate: Date;
    endDate: Date;
    isCurrent: boolean;
  }[] = [];

  if (canManage) {
    try {
      [branches, courses, academicYears] = await Promise.all([
        prisma.branch.findMany({
          where: ctx.isGlobalScope
            ? {
                instituteId: ctx.instituteId,
                OR: [{ isActive: true }, { id: result.batch.branchId }],
              }
            : {
                instituteId: ctx.instituteId,
                id: { in: ctx.allowedBranchIds },
                OR: [{ isActive: true }, { id: result.batch.branchId }],
              },
          select: { id: true, code: true, name: true },
          orderBy: { name: "asc" },
        }),
        prisma.course.findMany({
          where: {
            instituteId: ctx.instituteId,
            OR: [{ isActive: true }, { id: result.batch.courseId }],
          },
          select: { id: true, code: true, title: true, vertical: true },
          orderBy: { title: "asc" },
        }),
        prisma.academicYear.findMany({
          where: {
            instituteId: ctx.instituteId,
            OR: [{ isActive: true }, { id: result.batch.academicYearId }],
          },
          select: {
            id: true,
            code: true,
            name: true,
            startDate: true,
            endDate: true,
            isCurrent: true,
          },
          orderBy: { startDate: "desc" },
        }),
      ]);
    } catch (err) {
      if (isDatabaseUnavailableError(err)) {
        return <DatabaseUnavailableView />;
      }
      throw err;
    }
  }

  return (
    <div className="space-y-4">
      <Link
        href="/erp/batches"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Batches Directory
      </Link>

      <BatchDetailTabs
        branches={branches}
        courses={courses}
        academicYears={academicYears.map((ay) => ({
          ...ay,
          startDate: ay.startDate.toISOString().slice(0, 10),
          endDate: ay.endDate.toISOString().slice(0, 10),
        }))}
        canManage={canManage}
        canViewCourses={canViewCourses}
        canViewFaculty={canViewFaculty}
        canViewRoster={result.canViewRoster}
        studentAccessMode={result.studentAccessMode}
        batch={{
          id: result.batch.id,
          code: result.batch.code,
          name: result.batch.name,
          shift: result.batch.shift,
          maxCapacity: result.batch.maxCapacity,
          isActive: result.batch.isActive,
          activeStudentCount: result.activeStudentCount,
          branch: result.batch.branch,
          course: result.batch.course,
          academicYear: {
            ...result.batch.academicYear,
            startDate: result.batch.academicYear.startDate.toISOString().slice(0, 10),
            endDate: result.batch.academicYear.endDate.toISOString().slice(0, 10),
          },
          facultyAssignments: result.batch.facultyAssignments.map((fa) => ({
            id: fa.id,
            facultyId: fa.faculty.id,
            fullName: fa.faculty.user.fullName,
            employeeCode: fa.faculty.staff.employeeCode,
            specialization: fa.faculty.specialization,
            subject: fa.subject,
            status: fa.faculty.staff.status,
          })),
          enrolledStudents: result.enrolledStudents.map((s) => ({
            id: s.id,
            admissionNumber: s.admissionNumber,
            fullName: s.user.fullName,
            email: "email" in s.user ? (s.user.email as string | undefined) : undefined,
            phone: "phone" in s ? (s.phone as string | undefined) : undefined,
            academicStatus: s.academicStatus,
            admissionDate: s.admissionDate.toISOString().slice(0, 10),
          })),
          auditLogs: result.auditLogs.map((a) => ({
            id: a.id,
            action: a.action,
            actorEmail: a.actorEmail,
            createdAt: a.createdAt.toISOString(),
          })),
        }}
      />
    </div>
  );
}
