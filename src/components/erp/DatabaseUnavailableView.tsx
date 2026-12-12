import Link from "next/link";
import { Database, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DatabaseUnavailableView({
  title = "Database Not Connected Yet",
  description = "PostgreSQL / Prisma is currently not configured or reachable in this environment. No fabricated metrics or mock records are shown.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="max-w-2xl mx-auto mt-8 rounded-md border border-amber-200 bg-white p-8 shadow-sm space-y-4">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-md bg-amber-50 text-amber-700 border border-amber-200">
          <Database className="h-5 w-5" />
        </div>
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
            Database Integration Pending
          </span>
          <h1 className="font-display text-xl font-bold text-navy-900">{title}</h1>
        </div>
      </div>

      <p className="text-sm text-slate-600 leading-relaxed">{description}</p>

      <div className="rounded-md bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700 space-y-1.5 font-mono">
        <div>1. Configure DATABASE_URL &amp; DIRECT_URL in .env.local</div>
        <div>2. Run: npx prisma generate &amp;&amp; npx prisma migrate deploy</div>
        <div>3. Run: npm run db:seed</div>
      </div>

      <div className="pt-2 flex flex-wrap gap-3">
        <Button asChild variant="outline" size="sm">
          <Link href="/">
            <ArrowLeft className="h-4 w-4" />
            Return to Public Website
          </Link>
        </Button>
      </div>
    </div>
  );
}
