"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { recordAuditLog } from "@/lib/audit/logger";
import { sanitizeRedirectPath } from "@/lib/auth/permissions";
import { resolveSafeRecoveryOrigin } from "@/lib/services/security-policies";
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
} from "@/lib/validations/erp";

export interface AuthActionState {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string[]>;
}

export async function loginAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const raw = {
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
    next: String(formData.get("next") ?? ""),
  };

  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Please enter a valid email and password.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  let redirectTo = sanitizeRedirectPath(parsed.data.next);

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error || !data.user) {
      await recordAuditLog({
        actorEmail: parsed.data.email,
        action: "USER_LOGIN_FAILED",
        entityType: "User",
        metadata: { reason: error?.message ?? "Invalid credentials" },
      });
      return {
        ok: false,
        message: "Invalid email or password. Please verify your credentials.",
      };
    }

    const dbUser = await prisma.user.findUnique({
      where: { authUserId: data.user.id },
      include: {
        institute: {
          select: { id: true, isActive: true },
        },
        roleAssignments: {
          where: { isActive: true },
          include: { role: true },
        },
      },
    });

    if (!dbUser) {
      await supabase.auth.signOut();
      return {
        ok: false,
        message:
          "Your account exists in Auth but has not been provisioned in the ERP directory yet. Contact your Institute Administrator.",
      };
    }

    const scopedAssignments = dbUser.roleAssignments.filter(
      (r) => r.instituteId === dbUser.instituteId
    );

    if (
      dbUser.status !== "ACTIVE" ||
      !dbUser.institute.isActive ||
      scopedAssignments.length === 0
    ) {
      await supabase.auth.signOut();
      return {
        ok: false,
        message: "Your ERP account or institute is currently inactive or suspended.",
      };
    }

    await prisma.user.update({
      where: { id: dbUser.id },
      data: { lastLoginAt: new Date() },
    });

    const roleCodes = scopedAssignments.map((r) => r.role.code);

    await recordAuditLog({
      instituteId: dbUser.instituteId,
      branchId: dbUser.defaultBranchId,
      actorUserId: dbUser.id,
      actorEmail: dbUser.email,
      actorRole: roleCodes.join(","),
      action: "USER_LOGIN_SUCCESS",
      entityType: "User",
      entityId: dbUser.id,
    });

    if (!parsed.data.next) {
      redirectTo = "/erp/dashboard";
    }
  } catch (err) {
    console.error("Login action error:", err);
    if (isDatabaseUnavailableError(err)) {
      return {
        ok: false,
        message:
          "PostgreSQL database is not connected or migrations have not been applied yet. Verify DATABASE_URL and run the setup SQL or Prisma migrations.",
      };
    }
    return {
      ok: false,
      message:
        "Authentication service is not configured or unreachable. Verify Supabase environment variables.",
    };
  }

  redirect(redirectTo);
}

export async function logoutAction() {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const dbUser = await prisma.user
        .findUnique({
          where: { authUserId: user.id },
          select: { id: true, email: true, instituteId: true, defaultBranchId: true },
        })
        .catch(() => null);

      if (dbUser) {
        await recordAuditLog({
          instituteId: dbUser.instituteId,
          branchId: dbUser.defaultBranchId,
          actorUserId: dbUser.id,
          actorEmail: dbUser.email,
          action: "USER_LOGOUT",
          entityType: "User",
          entityId: dbUser.id,
        });
      }
    }

    await supabase.auth.signOut();
  } catch (err) {
    console.error("Logout error:", err);
  }

  redirect("/login");
}

export async function forgotPasswordAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const email = String(formData.get("email") ?? "");
  const parsed = forgotPasswordSchema.safeParse({ email });

  if (!parsed.success) {
    return {
      ok: false,
      message: "Please enter a valid email address.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const reqHeaders = await headers();
    const origin = resolveSafeRecoveryOrigin({
      configuredAppUrl: process.env.NEXT_PUBLIC_APP_URL,
      requestHost: reqHeaders.get("host"),
      nodeEnv: process.env.NODE_ENV,
    });

    if (!origin) {
      return {
        ok: false,
        message:
          "Password recovery redirect URL is not configured for this environment. Contact your administrator.",
      };
    }

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${origin}/auth/callback?next=/reset-password`,
    });

    if (error) {
      return {
        ok: false,
        message: "Unable to send reset link. Please verify Supabase Auth configuration.",
      };
    }

    await recordAuditLog({
      actorEmail: parsed.data.email,
      action: "PASSWORD_RESET_REQUESTED",
      entityType: "User",
    });

    return {
      ok: true,
      message:
        "If an account exists for that email, a password recovery link has been dispatched.",
    };
  } catch {
    return {
      ok: false,
      message: "Unable to connect to authentication service.",
    };
  }
}

export async function resetPasswordAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = resetPasswordSchema.safeParse({
    password: String(formData.get("password") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
  });

  if (!parsed.success) {
    return {
      ok: false,
      message: "Please check the password fields.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        ok: false,
        message: "Your password recovery session has expired. Please request a new reset link.",
      };
    }

    const dbUser = await prisma.user.findUnique({
      where: { authUserId: user.id },
      select: {
        id: true,
        status: true,
        instituteId: true,
        institute: { select: { isActive: true } },
        roleAssignments: {
          where: { isActive: true },
          select: { instituteId: true },
        },
      },
    });

    const hasInstituteRole = Boolean(
      dbUser?.roleAssignments.some((a) => a.instituteId === dbUser.instituteId)
    );

    if (
      !dbUser ||
      dbUser.status !== "ACTIVE" ||
      !dbUser.institute.isActive ||
      !hasInstituteRole
    ) {
      await supabase.auth.signOut();
      return {
        ok: false,
        message: "Your account is inactive or not authorized for password reset.",
      };
    }

    const { error } = await supabase.auth.updateUser({
      password: parsed.data.password,
    });

    if (error) {
      return {
        ok: false,
        message:
          "Unable to update password. Please verify password requirements and ensure your reset link has not expired.",
      };
    }

    await recordAuditLog({
      actorEmail: user.email ?? null,
      action: "PASSWORD_RESET_COMPLETED",
      entityType: "User",
    });
  } catch {
    return {
      ok: false,
      message: "Failed to update password.",
    };
  }

  redirect("/erp/dashboard");
}
