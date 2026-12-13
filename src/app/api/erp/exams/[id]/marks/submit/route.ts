import { NextResponse } from "next/server";
import { z } from "zod";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import {
  assertNonPortalMarksEntryActor,
  submitExaminationMarks,
  submitSubjectExamMarks,
} from "@/lib/services/examination-marks";
import { isSameOriginPostRequest } from "@/lib/services/security-policies";
import { isValidUuid } from "@/lib/validations/ids";
import {
  examMarksSubmitSchema,
  examSubjectMarksSubmitSchema,
} from "@/lib/validations/stage4d-phase5";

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

const submitScopeEnvelopeSchema = z.object({
  scope: z.enum(["SUBJECT", "EXAMINATION"], {
    errorMap: () => ({
      message: "Specify submission scope: 'SUBJECT' or 'EXAMINATION'.",
    }),
  }),
});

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
    const scopeCheck = submitScopeEnvelopeSchema.safeParse({ scope: obj.scope });
    if (!scopeCheck.success) {
      return errorJson(
        scopeCheck.error.issues[0]?.message ??
          "Specify submission scope: 'SUBJECT' or 'EXAMINATION'.",
        400,
        scopeCheck.error.flatten().fieldErrors
      );
    }

    if (scopeCheck.data.scope === "SUBJECT") {
      const subjectParsed = examSubjectMarksSubmitSchema.safeParse({
        examinationId: id,
        examSubjectId: obj.examSubjectId,
      });
      if (!subjectParsed.success) {
        return errorJson(
          subjectParsed.error.issues[0]?.message ??
            "Please select a valid examination subject to submit.",
          400,
          subjectParsed.error.flatten().fieldErrors
        );
      }

      const submitted = await submitSubjectExamMarks(ctx, subjectParsed.data);
      return NextResponse.json(
        { ok: true, data: submitted },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const examParsed = examMarksSubmitSchema.safeParse({
      examinationId: id,
      reason: obj.reason,
    });
    if (!examParsed.success) {
      return errorJson(
        examParsed.error.issues[0]?.message ??
          "Invalid examination marks submission payload.",
        400,
        examParsed.error.flatten().fieldErrors
      );
    }

    const submitted = await submitExaminationMarks(
      ctx,
      examParsed.data.examinationId,
      examParsed.data.reason
    );

    return NextResponse.json(
      { ok: true, data: submitted },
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
      formatActionError(err, "Failed to submit examination marks."),
      500
    );
  }
}
