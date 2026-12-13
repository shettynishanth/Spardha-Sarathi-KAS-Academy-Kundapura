import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import {
  assertNonPortalMarksEntryActor,
  getExamMarksWorkspace,
  saveDraftExamMarks,
} from "@/lib/services/examination-marks";
import { isSameOriginPostRequest } from "@/lib/services/security-policies";
import { isValidUuid, validateOptionalUuidParam } from "@/lib/validations/ids";
import { examMarksBulkDraftSchema } from "@/lib/validations/stage4d-phase5";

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

    const { searchParams } = new URL(request.url);
    const subjectCheck = validateOptionalUuidParam(
      searchParams.get("examSubjectId"),
      "examSubjectId"
    );
    if (!subjectCheck.ok) {
      return errorJson(subjectCheck.message, 400);
    }

    const workspace = await getExamMarksWorkspace(ctx, id, subjectCheck.value);
    if (workspace.status === "NOT_FOUND") {
      return errorJson("Examination or subject record not found.", 404);
    }
    if (workspace.status === "FORBIDDEN") {
      return errorJson(
        "Forbidden: you do not have access to marks for this examination or subject.",
        403
      );
    }

    return NextResponse.json(
      { ok: true, data: workspace },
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
      formatActionError(err, "Failed to load examination marks workspace."),
      500
    );
  }
}

export async function PUT(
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

    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_MARKS_ENTRY);
    assertNonPortalMarksEntryActor(ctx);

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

    const obj = body as Record<string, unknown>;
    const normalizedEntries =
      "entries" in obj
        ? obj.entries
        : "registrationId" in obj
          ? [
              {
                registrationId: obj.registrationId,
                studentId: obj.studentId,
                status: obj.status,
                marksObtained: obj.marksObtained,
                remarks: obj.remarks,
                expectedUpdatedAt: obj.expectedUpdatedAt,
              },
            ]
          : undefined;

    const parsed = examMarksBulkDraftSchema.safeParse({
      examinationId: id,
      examSubjectId: obj.examSubjectId,
      entries: normalizedEntries,
    });
    if (!parsed.success) {
      return errorJson(
        parsed.error.issues[0]?.message ??
          "Please fix the highlighted draft mark entries.",
        400,
        parsed.error.flatten().fieldErrors
      );
    }

    const saved = await saveDraftExamMarks(ctx, parsed.data);

    return NextResponse.json(
      { ok: true, data: saved },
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
      formatActionError(err, "Failed to save draft examination marks."),
      500
    );
  }
}
