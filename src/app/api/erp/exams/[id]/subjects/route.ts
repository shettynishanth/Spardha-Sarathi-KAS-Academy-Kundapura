import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import { assertNonPortalExamManager } from "@/lib/services/examinations";
import {
  createExamSubject,
  getExamSubjects,
  getExamTimetable,
} from "@/lib/services/examination-phase4";
import { isSameOriginPostRequest } from "@/lib/services/security-policies";
import { isValidUuid } from "@/lib/validations/ids";
import { examSubjectCreateSchema } from "@/lib/validations/stage4d";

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

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_VIEW);
    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return errorJson("Invalid examination identifier.", 400);
    }

    const view = new URL(request.url).searchParams.get("view");
    const result =
      view === "timetable"
        ? await getExamTimetable(ctx, id)
        : await getExamSubjects(ctx, id);

    if (result.status === "NOT_FOUND") {
      return errorJson("Examination record not found.", 404);
    }
    if (result.status === "FORBIDDEN") {
      return errorJson(
        "Forbidden: you do not have access to this examination.",
        403
      );
    }

    return NextResponse.json(
      { ok: true, data: result },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return errorJson(err.message, err.statusCode);
    }
    return errorJson(
      formatActionError(err, "Failed to load examination subjects."),
      500
    );
  }
}

export async function POST(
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

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return errorJson("Invalid JSON request body.", 400);
    }

    const parsed = examSubjectCreateSchema.safeParse({
      ...(body as Record<string, unknown>),
      examinationId: id,
    });
    if (!parsed.success) {
      return errorJson(
        "Please fix the highlighted subject fields.",
        400,
        parsed.error.flatten().fieldErrors
      );
    }

    const created = await createExamSubject(ctx, parsed.data);

    return NextResponse.json(
      { ok: true, data: created },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return errorJson(err.message, err.statusCode);
    }
    if (err instanceof DomainError) {
      return errorJson(err.message, 400);
    }
    return errorJson(
      formatActionError(err, "Failed to create examination subject."),
      500
    );
  }
}
