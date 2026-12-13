import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { hasNonPortalPermission } from "@/lib/auth/scope";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import {
  getAuthorizedExaminationDetail,
  getExaminationFormOptions,
} from "@/lib/services/examinations";
import { isValidUuid } from "@/lib/validations/ids";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { ExaminationDetailView } from "@/components/erp/exams/ExaminationDetailView";

export default async function ExaminationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.EXAMINATIONS_VIEW);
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
    result = await getAuthorizedExaminationDetail(ctx, id);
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
        title="Examination Access Denied"
        message="You do not have permission to view this examination."
      />
    );
  }

  const canManage =
    !result.isPortalOnlyView &&
    hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_MANAGE);
  const canAudit =
    !result.isPortalOnlyView &&
    hasNonPortalPermission(ctx, PERMISSIONS.AUDIT_VIEW);

  let formOptions: Awaited<ReturnType<typeof getExaminationFormOptions>> = {
    branches: [],
    academicYears: [],
    courses: [],
    batches: [],
  };

  if (canManage) {
    try {
      formOptions = await getExaminationFormOptions(ctx, {
        branchId: result.examination.branchId,
        academicYearId: result.examination.academicYearId,
        courseId: result.examination.courseId,
        batchId: result.examination.batchId,
      });
    } catch (err) {
      if (isDatabaseUnavailableError(err)) {
        return <DatabaseUnavailableView />;
      }
      throw err;
    }
  }

  const exam = result.examination;

  return (
    <div className="space-y-4">
      <Link
        href="/erp/exams"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Examinations
      </Link>

      <ExaminationDetailView
        canManage={canManage}
        canAudit={canAudit}
        hierarchyLocked={result.hierarchyLocked}
        isPortalOnlyView={result.isPortalOnlyView}
        branches={formOptions.branches}
        academicYears={formOptions.academicYears.map((ay) => ({
          id: ay.id,
          code: ay.code,
          name: ay.name,
          startDate: ay.startDate.toISOString().slice(0, 10),
          endDate: ay.endDate.toISOString().slice(0, 10),
          isCurrent: ay.isCurrent,
          isActive: ay.isActive,
        }))}
        courses={formOptions.courses}
        batches={formOptions.batches}
        examination={{
          id: exam.id,
          code: exam.code,
          name: exam.name,
          examType: exam.examType,
          description: exam.description,
          startDate: exam.startDate.toISOString().slice(0, 10),
          endDate: exam.endDate.toISOString().slice(0, 10),
          registrationDeadline: exam.registrationDeadline
            ? exam.registrationDeadline.toISOString().slice(0, 10)
            : null,
          isActive: exam.isActive,
          resultStatus: exam.resultStatus,
          createdAt: exam.createdAt.toISOString(),
          updatedAt: exam.updatedAt.toISOString(),
          submittedAt: exam.submittedAt ? exam.submittedAt.toISOString() : null,
          reviewedAt: exam.reviewedAt ? exam.reviewedAt.toISOString() : null,
          approvedAt: exam.approvedAt ? exam.approvedAt.toISOString() : null,
          publishedAt: exam.publishedAt ? exam.publishedAt.toISOString() : null,
          lastDecisionReason: exam.lastDecisionReason,
          branch: exam.branch,
          academicYear: {
            ...exam.academicYear,
            startDate: exam.academicYear.startDate.toISOString().slice(0, 10),
            endDate: exam.academicYear.endDate.toISOString().slice(0, 10),
          },
          course: exam.course,
          batch: exam.batch,
          createdBy: exam.createdBy,
          submittedBy: exam.submittedBy,
          reviewedBy: exam.reviewedBy,
          approvedBy: exam.approvedBy,
          publishedBy: exam.publishedBy,
          counts: {
            subjects: exam._count.subjects,
            registrations: exam._count.registrations,
            marks: exam._count.marks,
            studentResults: exam._count.studentResults,
          },
          auditLogs: result.auditLogs.map((a) => ({
            id: a.id,
            action: a.action,
            actorEmail: a.actorEmail,
            actorRole: a.actorRole,
            createdAt: a.createdAt.toISOString(),
          })),
        }}
      />
    </div>
  );
}
