"use client";

import Link from "next/link";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ErpError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isDbIssue =
    error.message.toLowerCase().includes("database") ||
    error.message.toLowerCase().includes("prisma");

  return (
    <div className="max-w-xl mx-auto mt-12 rounded-md border border-slate-200 bg-white p-8 shadow-sm space-y-4 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h1 className="font-display text-xl font-bold text-navy-900">
        {isDbIssue ? "Database Connection Unavailable" : "Unable to Load ERP View"}
      </h1>
      <p className="text-sm text-slate-600 leading-relaxed">
        {isDbIssue
          ? "PostgreSQL is not connected or migrations have not been applied yet. Configure DATABASE_URL and run Prisma migrations."
          : "An unexpected error occurred while loading this module."}
      </p>
      <div className="flex justify-center gap-3 pt-2">
        <Button type="button" variant="outline" onClick={reset}>
          Retry
        </Button>
        <Button asChild variant="default">
          <Link href="/login">
            <ArrowLeft className="h-4 w-4" />
            Back to Sign In
          </Link>
        </Button>
      </div>
    </div>
  );
}
