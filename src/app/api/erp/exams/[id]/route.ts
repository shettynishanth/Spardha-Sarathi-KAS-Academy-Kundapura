import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import { isSameOriginPostRequest } from "@/lib/services/security-policies";
import {
  assertNonPortalExamManager,
  getAuthorizedExaminationDetail,
  toggleExaminationActiveRecord,
  updateExaminationRecord,
} from "@/lib/services/examinations";
import { isValidUuid } from "@/lib/validations/ids";
import {
  examinationToggleActiveSchema,
  examinationUpdateSchema,
} from "@/lib/validations/stage4d";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

function errorJson(message: string, status: number, fieldErrors?: Record<string, string[]>) {
  return NextResponse.json(
    {
      ok: false,
      error: { message, ...(fieldErrors ? { fieldErrors } : {}) },
    },
    { status, headers: NO_STORE_HEADERS }
  );
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_VIEW);
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return errorJson("Invalid examination identifier.", 400);
    }

    const detail = await getAuthorizedExaminationDetail(ctx, id);
    if (detail.status === "NOT_FOUND") {
      return errorJson("Examination record not found.", 404);
    }
    if (detail.status === "FORBIDDEN") {
      return errorJson(
        "Forbidden: you do not have access to this examination.",
        403
      );
    }

    return NextResponse.json(
      { ok: true, data: detail.examination },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return errorJson(err.message, err.statusCode);
    }
    return errorJson(
      formatActionError(err, "Failed to load examination details."),
      500
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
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

    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_MANAGE);
    assertNonPortalExamManager(ctx);

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return errorJson("Invalid examination identifier.", 400);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorJson("Invalid JSON request body.", 400);
    }

    if (
      body &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      Object.keys(body).length === 1 &&
      "isActive" in body
    ) {
      const toggleParsed = examinationToggleActiveSchema.safeParse({
        examinationId: id,
        isActive: (body as { isActive: unknown }).isActive,
      });
      if (!toggleParsed.success) {
        return errorJson(
          "Invalid activation status payload.",
          400,
          toggleParsed.error.flatten().fieldErrors
        );
      }

      const toggled = await toggleExaminationActiveRecord(
        ctx,
        toggleParsed.data.examinationId,
        toggleParsed.data.isActive
      );
      return NextResponse.json(
        { ok: true, data: toggled },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const parsed = examinationUpdateSchema.safeParse({
      ...(body && typeof body === "object" && !Array.isArray(body) ? body : {}),
      examinationId: id,
    });
    if (!parsed.success) {
      return errorJson(
        "Please fix the highlighted examination fields.",
        400,
        parsed.error.flatten().fieldErrors
      );
    }

    const updated = await updateExaminationRecord(ctx, parsed.data);

    return NextResponse.json(
      { ok: true, data: updated },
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
      formatActionError(err, "Failed to update examination."),
      500
    );
  }
}
