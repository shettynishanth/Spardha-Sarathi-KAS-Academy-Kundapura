import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { hasNonPortalPermission } from "@/lib/auth/scope";
import { getBatchAllocationOptions } from "@/lib/services/enrollments";
import { isValidUuid } from "@/lib/validations/ids";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { BatchAllocationForm } from "@/components/erp/enrollments/BatchAllocationForm";

interface NewEnrollmentPageProps {
  searchParams: Promise<{
    studentId?: string;
    branchId?: string;
    courseId?: string;
    academicYearId?: string;
    batchId?: string;
  }>;
}

export default async function NewEnrollmentPage({
  searchParams,
}: NewEnrollmentPageProps) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.STUDENTS_MANAGE);
    if (
      !hasNonPortalPermission(ctx, PERMISSIONS.STUDENTS_MANAGE) ||
      !hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_VIEW)
    ) {
      throw new AuthorizationError(
        "Forbidden: missing non-portal enrollment management permissions.",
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
  const defaultStudentId = isValidUuid(sp.studentId) ? sp.studentId : undefined;
  const defaultBranchId = isValidUuid(sp.branchId) ? sp.branchId : undefined;
  const defaultCourseId = isValidUuid(sp.courseId) ? sp.courseId : undefined;
  const defaultAcademicYearId = isValidUuid(sp.academicYearId)
    ? sp.academicYearId
    : undefined;
  const defaultBatchId = isValidUuid(sp.batchId) ? sp.batchId : undefined;

  let options;
  try {
    options = await getBatchAllocationOptions(ctx);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  const serializedStudents = options.students.map((s) => ({
    id: s.id,
    admissionNumber: s.admissionNumber,
    fullName: s.user.fullName,
    branchId: s.branchId,
    branchCode: s.branch.code,
    courseId: s.courseId,
    academicYearId: s.academicYearId,
    batchId: s.batchId,
    currentBatchLabel: s.batch ? `${s.batch.code} — ${s.batch.name}` : null,
  }));

  const serializedAcademicYears = options.academicYears.map((ay) => ({
    id: ay.id,
    code: ay.code,
    name: ay.name,
    startDate: ay.startDate.toISOString().slice(0, 10),
    endDate: ay.endDate.toISOString().slice(0, 10),
    isCurrent: ay.isCurrent,
  }));

  const serializedBatches = options.batches.map((b) => ({
    id: b.id,
    branchId: b.branchId,
    courseId: b.courseId,
    academicYearId: b.academicYearId,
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

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <Link
          href="/erp/enrollments"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-navy-900 mb-3"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Enrollments
        </Link>
        <h1 className="font-display text-2xl font-bold text-navy-900">
          Enroll Student &amp; Allocate Batch
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Select an active student, branch, academic session, course, and eligible batch
          with live seat capacity verification.
        </p>
      </div>

      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm">
        <BatchAllocationForm
          students={serializedStudents}
          branches={options.branches}
          academicYears={serializedAcademicYears}
          courses={options.courses}
          batches={serializedBatches}
          defaultStudentId={defaultStudentId}
          defaultBranchId={defaultBranchId}
          defaultCourseId={defaultCourseId}
          defaultAcademicYearId={defaultAcademicYearId}
          defaultBatchId={defaultBatchId}
        />
      </div>
    </div>
  );
}
