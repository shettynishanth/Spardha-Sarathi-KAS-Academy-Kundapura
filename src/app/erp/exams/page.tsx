import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { ModuleFoundationCard } from "@/components/erp/ModuleFoundationCard";

export default async function ErpExamsPage() {
  try {
    await requirePermission(PERMISSIONS.EXAMS_VIEW);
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
      moduleName="Examinations & Results"
      requiredPermission={PERMISSIONS.EXAMS_VIEW}
      description="Schedule Prelims/Mains mock tests, evaluate assignments, compute ranks, and publish official results."
      plannedCapabilities={[
        "Weekly, Prelims, Mains & Scholarship test definitions",
        "Negative marking & bulk CSV marks import",
        "Automated batch rank & institute rank calculation",
        "Approval-gated result publication to Student/Parent portals",
      ]}
    />
  );
}
