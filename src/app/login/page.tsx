import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, GraduationCap, ShieldCheck } from "lucide-react";
import { INSTITUTE_CONFIG } from "@/config/site";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "ERP & Portal Login",
  description: `Secure sign-in for ${INSTITUTE_CONFIG.shortName} administrators, faculty, students, and parents.`,
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50">
      {/* Left Institutional Panel */}
      <div className="hidden lg:flex lg:col-span-5 bg-navy-950 text-white p-12 flex-col justify-between border-r border-navy-800">
        <div className="space-y-8">
          <Link href="/" className="inline-flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-md bg-navy-900 border border-white/15">
              <GraduationCap className="h-6 w-6 text-saffron-500" />
            </div>
            <div>
              <div className="font-display text-lg font-bold text-white">
                {INSTITUTE_CONFIG.shortName}
              </div>
              <div className="text-[11px] uppercase tracking-[0.14em] text-slate-400">
                Institute Management ERP
              </div>
            </div>
          </Link>

          <div className="space-y-4 pt-8">
            <span className="inline-flex items-center gap-1.5 rounded-sm bg-saffron-600/20 border border-saffron-500/30 px-2.5 py-1 text-xs font-semibold text-saffron-100">
              <ShieldCheck className="h-3.5 w-3.5 text-saffron-500" />
              Server-Enforced RBAC
            </span>
            <h1 className="font-display text-3xl font-bold leading-tight text-white">
              Unified Operations Across Campuses, Faculty &amp; Aspirants
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Role-scoped access for Super Admins, Institute Admins, Principals, Branch Managers, Accountants, Admission Staff, Faculty, Students, and Parents.
            </p>
          </div>
        </div>

        <div className="space-y-3 border-t border-white/10 pt-6 text-xs text-slate-400">
          <p>
            Protected by Supabase Auth HTTP-only sessions, server-side permission guards, branch isolation, and administrative audit logging.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-saffron-500 hover:text-saffron-100 font-semibold"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Public Website
          </Link>
        </div>
      </div>

      {/* Right Sign-In Form */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center justify-between">
            <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-navy-900">
              <ArrowLeft className="h-4 w-4" />
              Public Website
            </Link>
            <span className="text-xs font-bold uppercase tracking-wider text-saffron-700">
              ERP &amp; Portals
            </span>
          </div>

          <div className="rounded-md border border-slate-200 bg-white p-7 sm:p-9 shadow-sm space-y-6">
            <div>
              <h2 className="font-display text-2xl font-bold text-navy-900">
                Sign In to Your Workspace
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Enter your institute-provisioned credentials to continue.
              </p>
            </div>

            <LoginForm nextPath={params.next} initialError={params.error} />
          </div>

          <p className="text-center text-xs text-slate-500">
            Accounts are provisioned internally by your Institute or Branch Administrator.
          </p>
        </div>
      </div>
    </div>
  );
}
