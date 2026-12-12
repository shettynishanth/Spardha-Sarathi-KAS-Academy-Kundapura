"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Mail } from "lucide-react";
import { forgotPasswordAction, type AuthActionState } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: AuthActionState = { ok: false };

export default function ForgotPasswordPage() {
  const [state, formAction, isPending] = useActionState(
    forgotPasswordAction,
    INITIAL_STATE
  );

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md rounded-md border border-slate-200 bg-white p-8 shadow-sm space-y-6">
        <div className="space-y-2">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Login
          </Link>
          <h1 className="font-display text-2xl font-bold text-navy-900">
            Reset Your Password
          </h1>
          <p className="text-sm text-slate-600">
            Enter your registered email address to receive a secure password recovery link.
          </p>
        </div>

        {state.message && (
          <div
            role={state.ok ? "status" : "alert"}
            className={`rounded-md border p-3.5 text-sm flex items-start gap-2.5 ${
              state.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            {state.ok ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            )}
            <span>{state.message}</span>
          </div>
        )}

        <form action={formAction} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="email">Registered Email</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                id="email"
                name="email"
                type="email"
                required
                placeholder="name@takshashila-academy.example"
                className="pl-9"
              />
            </div>
            {state.fieldErrors?.email && (
              <p className="text-xs text-red-600">{state.fieldErrors.email[0]}</p>
            )}
          </div>

          <Button type="submit" disabled={isPending} className="w-full">
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Sending Recovery Link...
              </>
            ) : (
              "Send Password Reset Link"
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
