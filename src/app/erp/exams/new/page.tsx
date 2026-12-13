import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { hasNonPortalPermission } from "@/lib/auth/scope";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { getExaminationFormOptions } from "@/lib/services/examinations";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { ExaminationForm } from "@/components/erp/exams/ExaminationForm";

export default async function NewExaminationPage() {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.EXAMINATIONS_MANAGE);
    if (!hasNonPortalPermission(ctx, PERMISSIONS.EXAMINATIONS_MANAGE)) {
      throw new AuthorizationError(
        "Forbidden: missing non-portal examination management permission.",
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

  let options;
  try {
    options = await getExaminationFormOptions(ctx);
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
          href="/erp/exams"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Examinations
        </Link>
        <h1 className="mt-2 font-display text-2xl font-bold text-navy-900">
          Create Examination
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Schedule a new competitive examination within an authorized branch,
          academic year, course, and optional batch cohort.
        </p>
      </div>

      <ExaminationForm
        mode="create"
        branches={options.branches}
        academicYears={options.academicYears.map((ay) => ({
          id: ay.id,
          code: ay.code,
          name: ay.name,
          startDate: ay.startDate.toISOString().slice(0, 10),
          endDate: ay.endDate.toISOString().slice(0, 10),
          isCurrent: ay.isCurrent,
          isActive: ay.isActive,
        }))}
        courses={options.courses}
        batches={options.batches}
      />
    </div>
  );
}
