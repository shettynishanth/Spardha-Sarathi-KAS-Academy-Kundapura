"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AlertCircle, Loader2, Lock, Mail } from "lucide-react";
import { loginAction, type AuthActionState } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: AuthActionState = { ok: true };

export function LoginForm({
  nextPath,
  initialError,
}: {
  nextPath?: string;
  initialError?: string;
}) {
  const [state, formAction, isPending] = useActionState(loginAction, INITIAL_STATE);

  const errorBanner =
    !state.ok && state.message
      ? state.message
      : initialError === "account_suspended"
        ? "Your account is currently suspended or inactive. Contact your administrator."
        : initialError === "account_unprovisioned"
          ? "Authenticated via Supabase, but no matching ERP user profile was found. Ask an admin to provision your role."
          : initialError === "auth_not_configured"
            ? "Supabase environment variables are not configured yet in .env.local."
            : initialError === "database_unavailable"
              ? "PostgreSQL database is not connected or Prisma migrations have not been applied yet. Configure DATABASE_URL and run migrations before signing into the ERP."
              : initialError === "auth_callback_failed"
              ? "Authentication callback failed or expired. Please sign in again."
              : null;

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={nextPath ?? ""} />

      {errorBanner && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 flex items-start gap-2.5"
        >
          <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
          <span>{errorBanner}</span>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="email">Institutional Email</Label>
        <div className="relative">
          <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <Input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="name@takshashila-academy.example"
            className="pl-9"
          />
        </div>
        {state.fieldErrors?.email && (
          <p className="text-xs text-red-600">{state.fieldErrors.email[0]}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <Link
            href="/forgot-password"
            className="text-xs font-semibold text-royal-600 hover:text-navy-900"
          >
            Forgot password?
          </Link>
        </div>
        <div className="relative">
          <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <Input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            placeholder="••••••••••"
            className="pl-9"
          />
        </div>
        {state.fieldErrors?.password && (
          <p className="text-xs text-red-600">{state.fieldErrors.password[0]}</p>
        )}
      </div>

      <Button
        type="submit"
        variant="default"
        size="lg"
        disabled={isPending}
        className="w-full"
      >
        {isPending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Verifying Session...
          </>
        ) : (
          "Sign In to ERP & Portal"
        )}
      </Button>
    </form>
  );
}
