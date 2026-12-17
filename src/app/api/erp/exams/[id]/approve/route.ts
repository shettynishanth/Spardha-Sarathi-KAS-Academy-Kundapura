import { NextResponse } from "next/server";
import { z } from "zod";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import {
  approveExaminationResults,
  assertNonPortalResultsApprover,
  rejectExaminationResultsAtApproval,
} from "@/lib/services/examination-lifecycle";
import { isSameOriginPostRequest } from "@/lib/services/security-policies";
import { isValidUuid } from "@/lib/validations/ids";
import {
  examResultsApproveSchema,
  examResultsRejectApprovalSchema,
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

const approveActionEnvelopeSchema = z.object({
  action: z.enum(["APPROVE", "REJECT_APPROVAL"]).default("APPROVE"),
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
      PERMISSIONS.EXAMINATIONS_RESULTS_APPROVE
    );
    assertNonPortalResultsApprover(ctx);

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

    const actionCheck = approveActionEnvelopeSchema.safeParse({
      action: obj.action,
    });
    if (!actionCheck.success) {
      return errorJson(
        "Specify approval action: 'APPROVE' or 'REJECT_APPROVAL'.",
        400,
        actionCheck.error.flatten().fieldErrors
      );
    }

    if (actionCheck.data.action === "REJECT_APPROVAL") {
      const parsed = examResultsRejectApprovalSchema.safeParse({
        examinationId: id,
        reason: obj.reason,
      });
      if (!parsed.success) {
        return errorJson(
          parsed.error.issues[0]?.message ??
            "A rejection reason between 3 and 300 characters is mandatory.",
          400,
          parsed.error.flatten().fieldErrors
        );
      }

      const rejected = await rejectExaminationResultsAtApproval(
        ctx,
        parsed.data.examinationId,
        parsed.data.reason
      );
      return NextResponse.json(
        { ok: true, data: rejected },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const parsed = examResultsApproveSchema.safeParse({
      examinationId: id,
      reason: obj.reason,
    });
    if (!parsed.success) {
      return errorJson(
        parsed.error.issues[0]?.message ?? "Invalid approval payload.",
        400,
        parsed.error.flatten().fieldErrors
      );
    }

    const approved = await approveExaminationResults(
      ctx,
      parsed.data.examinationId,
      parsed.data.reason
    );
    return NextResponse.json(
      { ok: true, data: approved },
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
      formatActionError(err, "Failed to process examination approval action."),
      500
    );
  }
}
