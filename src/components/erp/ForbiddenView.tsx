import Link from "next/link";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ForbiddenView({
  title = "Access Restricted",
  message = "Your assigned role does not permit access to this ERP module or branch.",
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div className="max-w-xl mx-auto mt-12 rounded-md border border-red-200 bg-white p-8 text-center space-y-4 shadow-sm">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
        <ShieldAlert className="h-6 w-6" />
      </div>
      <h1 className="font-display text-xl font-bold text-navy-900">{title}</h1>
      <p className="text-sm text-slate-600 leading-relaxed">{message}</p>
      <div className="pt-2">
        <Button asChild variant="outline">
          <Link href="/erp/dashboard">
            <ArrowLeft className="h-4 w-4" />
            Return to Dashboard
          </Link>
        </Button>
      </div>
    </div>
  );
}
