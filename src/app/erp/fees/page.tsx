import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { ModuleFoundationCard } from "@/components/erp/ModuleFoundationCard";

export default async function ErpFeesPage() {
  try {
    await requirePermission(PERMISSIONS.FEES_VIEW);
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
      moduleName="Fees & Finance"
      requiredPermission={PERMISSIONS.FEES_VIEW}
      description="Ledger-grade fee structures, installment schedules, discount approvals, payment receipts, and refunds."
      plannedCapabilities={[
        "Course & branch-level fee structures with installment plans",
        "Approval-gated scholarships & waivers with separation of duties",
        "Multi-mode payment recording (Cash, UPI, Card, NEFT, Cheque)",
        "Sequential PDF receipts & immutable reversal ledger entries",
      ]}
    />
  );
}
