import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import {
  assertNonPortalExamRegistrar,
  cancelExamRegistration,
  reactivateExamRegistration,
} from "@/lib/services/examination-registration";
import { isSameOriginPostRequest } from "@/lib/services/security-policies";
import { isValidUuid } from "@/lib/validations/ids";
import {
  examRegistrationCancelSchema,
  examRegistrationReactivateSchema,
} from "@/lib/validations/stage4d";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

function errorJson(
  message: string,
  status: number,
  fieldErrors?: Record<string, string[]>
) {
  return NextResponse.json(
    {
      ok: false,
      error: { message, ...(fieldErrors ? { fieldErrors } : {}) },
    },
    { status, headers: NO_STORE_HEADERS }
  );
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; registrationId: string }> }
) {
  try {
    if (
      !isSameOriginPostRequest({
        originHeader: request.headers.get("origin"),
        refererHeader: request.headers.get("referer"),
        requestUrl: request.url,
        configuredAppUrl: process.env.NEXT_PUBLIC_APP_URL,
      })
    ) {
      return errorJson("Forbidden: cross-origin request rejected.", 403);
    }

    const ctx = await requireApiPermission(
      PERMISSIONS.EXAMINATIONS_REGISTER_STUDENTS
    );
    assertNonPortalExamRegistrar(ctx);

    const { id, registrationId } = await context.params;
    if (!isValidUuid(id)) {
      return errorJson("Invalid examination identifier.", 400);
    }
    if (!isValidUuid(registrationId)) {
      return errorJson("Invalid registration identifier.", 400);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorJson("Invalid JSON request body.", 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return errorJson("Invalid JSON request body.", 400);
    }

    const payloadObj = body as Record<string, unknown>;
    const rawAction =
      typeof payloadObj.action === "string"
        ? payloadObj.action.trim().toUpperCase()
        : undefined;
    const rawStatus =
      typeof payloadObj.status === "string"
        ? payloadObj.status.trim().toUpperCase()
        : undefined;

    const isCancel =
      rawAction === "CANCEL" ||
      (!rawAction && rawStatus === "CANCELLED");
    const isReactivate =
      rawAction === "REACTIVATE" ||
      (!rawAction && rawStatus === "REGISTERED");

    if (!isCancel && !isReactivate) {
      return errorJson(
        "Specify a valid registration update action ('CANCEL' or 'REACTIVATE').",
        400
      );
    }

    if (isCancel) {
      const parsed = examRegistrationCancelSchema.safeParse({
        examinationId: id,
        registrationId,
        reason: payloadObj.reason,
      });
      if (!parsed.success) {
        return errorJson(
          parsed.error.issues[0]?.message ??
            "Please provide a valid cancellation reason.",
          400,
          parsed.error.flatten().fieldErrors
        );
      }

      const cancelled = await cancelExamRegistration(ctx, parsed.data);
      return NextResponse.json(
        { ok: true, data: cancelled },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const parsed = examRegistrationReactivateSchema.safeParse({
      examinationId: id,
      registrationId,
    });
    if (!parsed.success) {
      return errorJson(
        "Invalid registration reactivation payload.",
        400,
        parsed.error.flatten().fieldErrors
      );
    }

    const reactivated = await reactivateExamRegistration(ctx, parsed.data);
    return NextResponse.json(
      { ok: true, data: reactivated },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return errorJson(err.message, err.statusCode);
    }
    if (err instanceof DomainError) {
      return errorJson(err.message, 400);
    }
    return errorJson(
      formatActionError(err, "Failed to update examination registration."),
      500
    );
  }
}
