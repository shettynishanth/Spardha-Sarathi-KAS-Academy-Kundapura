import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { hasNonPortalPermission, hasPermissionInContext } from "@/lib/auth/scope";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { getAuthorizedCourseDetail } from "@/lib/services/academics";
import { isValidUuid } from "@/lib/validations/ids";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { CourseDetailTabs } from "@/components/erp/courses/CourseDetailTabs";

export default async function CourseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.COURSES_VIEW);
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
    result = await getAuthorizedCourseDetail(ctx, id);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  if (result.status === "NOT_FOUND") {
    notFound();
  }

  const canManage = hasNonPortalPermission(ctx, PERMISSIONS.COURSES_MANAGE);
  const canViewBatches = hasPermissionInContext(ctx, PERMISSIONS.BATCHES_VIEW);
  const canManageBatches = hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_MANAGE);

  return (
    <div className="space-y-4">
      <Link
        href="/erp/courses"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Courses Catalog
      </Link>

      <CourseDetailTabs
        canManage={canManage}
        canViewBatches={canViewBatches}
        canManageBatches={canManageBatches}
        course={{
          id: result.course.id,
          code: result.course.code,
          title: result.course.title,
          vertical: result.course.vertical,
          durationMonths: result.course.durationMonths,
          isActive: result.course.isActive,
          createdAt: result.course.createdAt.toISOString(),
          updatedAt: result.course.updatedAt.toISOString(),
          activeEnrollmentCount: result.activeEnrollmentCount,
          batches: result.batches.map((b) => ({
            id: b.id,
            code: b.code,
            name: b.name,
            shift: b.shift,
            maxCapacity: b.maxCapacity,
            isActive: b.isActive,
            activeStudents: b._count.students,
            branch: b.branch,
            academicYear: {
              id: b.academicYear.id,
              code: b.academicYear.code,
              name: b.academicYear.name,
            },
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
