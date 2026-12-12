import { Loader2 } from "lucide-react";

export default function ErpLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[320px] items-center justify-center rounded-md border border-slate-200 bg-white p-8 shadow-sm"
    >
      <div className="flex flex-col items-center gap-3 text-slate-600">
        <Loader2 className="h-6 w-6 animate-spin text-royal-600" />
        <p className="text-sm font-medium text-navy-900">Loading ERP view...</p>
      </div>
    </div>
  );
}
