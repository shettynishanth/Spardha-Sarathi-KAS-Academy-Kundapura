import { NextResponse } from "next/server";
import { z } from "zod";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import {
  assertNonPortalResultsPublisher,
  publishExaminationResults,
  reopenPublishedExaminationResults,
} from "@/lib/services/examination-lifecycle";
import { isSameOriginPostRequest } from "@/lib/services/security-policies";
import { isValidUuid } from "@/lib/validations/ids";
import {
  examResultsPublishSchema,
  examResultsReopenSchema,
} from "@/lib/validations/stage4d-phase6";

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

const publishActionEnvelopeSchema = z.object({
  action: z.enum(["PUBLISH", "REOPEN"]).default("PUBLISH"),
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

    const ctx = await requireApiPermission(
      PERMISSIONS.EXAMINATIONS_RESULTS_PUBLISH
    );
    assertNonPortalResultsPublisher(ctx);

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return errorJson("Invalid examination identifier.", 400);
    }

    let obj: Record<string, unknown> = {};
    const contentLength = request.headers.get("content-length");
    if (contentLength !== "0") {
      const text = await request.text();
      if (text.trim().length > 0) {
        let parsedBody: unknown;
        try {
          parsedBody = JSON.parse(text);
        } catch {
          return errorJson("Invalid JSON request body.", 400);
        }
        if (
          !parsedBody ||
          typeof parsedBody !== "object" ||
          Array.isArray(parsedBody)
        ) {
          return errorJson("Invalid JSON request body.", 400);
        }
        obj = parsedBody as Record<string, unknown>;
      }
    }

    const actionCheck = publishActionEnvelopeSchema.safeParse({
      action: obj.action,
    });
    if (!actionCheck.success) {
      return errorJson(
        "Specify publication action: 'PUBLISH' or 'REOPEN'.",
        400,
        actionCheck.error.flatten().fieldErrors
      );
    }

    if (actionCheck.data.action === "REOPEN") {
      const parsed = examResultsReopenSchema.safeParse({
        examinationId: id,
        reason: obj.reason,
      });
      if (!parsed.success) {
        return errorJson(
          parsed.error.issues[0]?.message ??
            "A reopening reason between 3 and 300 characters is mandatory.",
          400,
          parsed.error.flatten().fieldErrors
        );
      }

      const reopened = await reopenPublishedExaminationResults(
        ctx,
        parsed.data.examinationId,
        parsed.data.reason
      );
      return NextResponse.json(
        { ok: true, data: reopened },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const parsed = examResultsPublishSchema.safeParse({
      examinationId: id,
      reason: obj.reason,
    });
    if (!parsed.success) {
      return errorJson(
        parsed.error.issues[0]?.message ?? "Invalid publication payload.",
        400,
        parsed.error.flatten().fieldErrors
      );
    }

    const published = await publishExaminationResults(
      ctx,
      parsed.data.examinationId,
      parsed.data.reason
    );
    return NextResponse.json(
      { ok: true, data: published },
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
      formatActionError(err, "Failed to process examination publication action."),
      500
    );
  }
}
