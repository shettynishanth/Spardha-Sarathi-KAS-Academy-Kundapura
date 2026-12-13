import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import {
  assertNonPortalMarksCorrector,
  correctSubmittedExamMark,
} from "@/lib/services/examination-marks-review";
import { isSameOriginPostRequest } from "@/lib/services/security-policies";
import { isValidUuid } from "@/lib/validations/ids";
import { examMarkCorrectionSchema } from "@/lib/validations/stage4d-phase5";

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
  context: { params: Promise<{ id: string; markId: string }> }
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
      PERMISSIONS.EXAMINATIONS_MARKS_CORRECT
    );
    assertNonPortalMarksCorrector(ctx);

    const { id, markId } = await context.params;
    if (!isValidUuid(id)) {
      return errorJson("Invalid examination identifier.", 400);
    }
    if (!isValidUuid(markId)) {
      return errorJson("Invalid mark identifier.", 400);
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

    const parsed = examMarkCorrectionSchema.safeParse({
      ...(body as Record<string, unknown>),
      examinationId: id,
      markId,
    });
    if (!parsed.success) {
      return errorJson(
        parsed.error.issues[0]?.message ??
          "Please fix the highlighted mark correction fields.",
        400,
        parsed.error.flatten().fieldErrors
      );
    }

    const corrected = await correctSubmittedExamMark(ctx, parsed.data);

    return NextResponse.json(
      { ok: true, data: corrected },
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
      formatActionError(err, "Failed to correct submitted examination mark."),
      500
    );
  }
}
