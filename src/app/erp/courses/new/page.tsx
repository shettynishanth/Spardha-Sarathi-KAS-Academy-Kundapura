import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { hasNonPortalPermission } from "@/lib/auth/scope";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { CourseForm } from "@/components/erp/courses/CourseForm";

export default async function NewCoursePage() {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.COURSES_MANAGE);
    if (!hasNonPortalPermission(ctx, PERMISSIONS.COURSES_MANAGE)) {
      throw new AuthorizationError(
        "Forbidden: missing non-portal course management permission.",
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

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <Link
          href="/erp/courses"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Courses Catalog
        </Link>
        <h1 className="mt-2 font-display text-2xl font-bold text-navy-900">
          Create Master Course
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Register an institute-level competitive exam programme before scheduling branch batches.
        </p>
      </div>

      <CourseForm mode="create" />
    </div>
  );
}
