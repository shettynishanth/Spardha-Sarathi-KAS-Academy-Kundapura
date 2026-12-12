import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { ModuleFoundationCard } from "@/components/erp/ModuleFoundationCard";

export default async function ErpReportsPage() {
  try {
    await requirePermission(PERMISSIONS.REPORTS_VIEW);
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
    <ModuleFoundationCard
      moduleName="Analytics & Reports"
      requiredPermission={PERMISSIONS.REPORTS_VIEW}
      description="Executive and branch-level reporting for admissions, attendance trends, exam outcomes, and fee collections."
      plannedCapabilities={[
        "Enquiry-to-admission conversion & batch fill-rate analytics",
        "Chronic absenteeism & subject-wise attendance summaries",
        "Test series rank distribution & batch performance trends",
        "Daily collection register & overdue aging CSV exports",
      ]}
    />
  );
}
