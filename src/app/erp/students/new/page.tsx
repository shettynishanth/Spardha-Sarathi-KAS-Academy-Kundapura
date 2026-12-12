import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { StudentAdmissionForm } from "@/components/erp/students/StudentAdmissionForm";

export default async function NewStudentAdmissionPage() {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.STUDENTS_MANAGE);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return <ForbiddenView message={err.message} />;
    }
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  const branchWhere = ctx.isGlobalScope
    ? { instituteId: ctx.instituteId, isActive: true }
    : {
        instituteId: ctx.instituteId,
        isActive: true,
        id: { in: ctx.allowedBranchIds },
      };

  let branches;
  let academicYears;
  let courses;
  let batches;
  try {
    [branches, academicYears, courses, batches] = await Promise.all([
      prisma.branch.findMany({
        where: branchWhere,
        select: { id: true, code: true, name: true },
        orderBy: [{ isHeadquarters: "desc" }, { name: "asc" }],
      }),
      prisma.academicYear.findMany({
        where: { instituteId: ctx.instituteId, isActive: true },
        select: { id: true, code: true, name: true, isCurrent: true },
        orderBy: { startDate: "desc" },
      }),
      prisma.course.findMany({
        where: { instituteId: ctx.instituteId, isActive: true },
        select: { id: true, code: true, title: true, vertical: true },
        orderBy: { title: "asc" },
      }),
      prisma.batch.findMany({
        where: ctx.isGlobalScope
          ? { instituteId: ctx.instituteId, isActive: true }
          : {
              instituteId: ctx.instituteId,
              isActive: true,
              branchId: { in: ctx.allowedBranchIds },
            },
        select: {
          id: true,
          branchId: true,
          courseId: true,
          academicYearId: true,
          code: true,
          name: true,
        },
        orderBy: { name: "asc" },
      }),
    ]);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <Link
          href="/erp/students"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Student Directory
        </Link>
        <h1 className="mt-2 font-display text-2xl font-bold text-navy-900">
          New Student Admission
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Creates student profile, Supabase Auth portal user, initial enrolment history, and primary guardian link atomically.
        </p>
      </div>

      <StudentAdmissionForm
        branches={branches}
        academicYears={academicYears}
        courses={courses}
        batches={batches}
      />
    </div>
  );
}
