import { Clock, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface ModuleFoundationCardProps {
  moduleName: string;
  requiredPermission: string;
  stageLabel?: string;
  description: string;
  plannedCapabilities: string[];
}

export function ModuleFoundationCard({
  moduleName,
  requiredPermission,
  stageLabel = "Stage 2 Foundation Active — Operational Module Pending Next Stage",
  description,
  plannedCapabilities,
}: ModuleFoundationCardProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900">
            {moduleName}
          </h1>
          <p className="text-sm text-slate-600 mt-1">{description}</p>
        </div>
        <Badge variant="royal" className="self-start gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5" />
          RBAC: {requiredPermission}
        </Badge>
      </div>

      <div className="rounded-md border border-slate-200 bg-white p-6 sm:p-8 space-y-5 shadow-sm">
        <div className="inline-flex items-center gap-2 rounded-sm bg-saffron-50 border border-saffron-600/20 px-3 py-1 text-xs font-semibold text-saffron-700">
          <Clock className="h-3.5 w-3.5" />
          <span>{stageLabel}</span>
        </div>

        <div className="space-y-2">
          <h2 className="font-display text-base font-bold text-navy-900">
            Authorized Scope &amp; Upcoming Capabilities
          </h2>
          <ul className="grid gap-2.5 sm:grid-cols-2 text-sm text-slate-600 pt-1">
            {plannedCapabilities.map((cap) => (
              <li
                key={cap}
                className="flex items-start gap-2 rounded-md border border-slate-100 bg-slate-50 p-3"
              >
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-royal-600 shrink-0" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
