"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AlertCircle, Loader2, Lock } from "lucide-react";
import { resetPasswordAction, type AuthActionState } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: AuthActionState = { ok: false };

export default function ResetPasswordPage() {
  const [state, formAction, isPending] = useActionState(
    resetPasswordAction,
    INITIAL_STATE
  );

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md rounded-md border border-slate-200 bg-white p-8 shadow-sm space-y-6">
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold text-navy-900">
            Set New Password
          </h1>
          <p className="text-sm text-slate-600">
            Choose a strong password (minimum 10 characters) for your institute account.
          </p>
        </div>

        {state.message && !state.ok && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 flex items-start gap-2.5"
          >
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            <span>{state.message}</span>
          </div>
        )}

        <form action={formAction} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="password">New Password</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                id="password"
                name="password"
                type="password"
                required
                minLength={10}
                className="pl-9"
              />
            </div>
            {state.fieldErrors?.password && (
              <p className="text-xs text-red-600">{state.fieldErrors.password[0]}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirmPassword">Confirm New Password</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                required
                minLength={10}
                className="pl-9"
              />
            </div>
            {state.fieldErrors?.confirmPassword && (
              <p className="text-xs text-red-600">
                {state.fieldErrors.confirmPassword[0]}
              </p>
            )}
          </div>

          <Button type="submit" disabled={isPending} className="w-full">
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Updating Password...
              </>
            ) : (
              "Update Password & Continue"
            )}
          </Button>
        </form>

        <div className="text-center">
          <Link
            href="/login"
            className="text-xs font-semibold text-royal-600 hover:text-navy-900"
          >
            Return to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
