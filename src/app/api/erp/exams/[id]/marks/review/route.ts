import { NextResponse } from "next/server";
import { z } from "zod";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import {
  assertNonPortalMarksCorrector,
  assertNonPortalMarksReviewer,
  resubmitReturnedExaminationMarks,
  returnExaminationMarksForCorrection,
  startExaminationMarksReview,
} from "@/lib/services/examination-marks-review";
import { isSameOriginPostRequest } from "@/lib/services/security-policies";
import { isValidUuid } from "@/lib/validations/ids";
import {
  examMarksSubmitSchema,
  examReturnForCorrectionSchema,
  examStartReviewSchema,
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

const reviewActionEnvelopeSchema = z.object({
  action: z.enum(["START_REVIEW", "RETURN_FOR_CORRECTION", "RESUBMIT"], {
    errorMap: () => ({
      message:
        "Specify review action: 'START_REVIEW', 'RETURN_FOR_CORRECTION', or 'RESUBMIT'.",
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

    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_VIEW);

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
    const actionCheck = reviewActionEnvelopeSchema.safeParse({
      action: obj.action,
    });
    if (!actionCheck.success) {
      return errorJson(
        actionCheck.error.issues[0]?.message ??
          "Specify review action: 'START_REVIEW', 'RETURN_FOR_CORRECTION', or 'RESUBMIT'.",
        400,
        actionCheck.error.flatten().fieldErrors
      );
    }

    if (actionCheck.data.action === "START_REVIEW") {
      assertNonPortalMarksReviewer(ctx);
      const parsed = examStartReviewSchema.safeParse({
        examinationId: id,
        reason: obj.reason,
      });
      if (!parsed.success) {
        return errorJson(
          parsed.error.issues[0]?.message ?? "Invalid review start payload.",
          400,
          parsed.error.flatten().fieldErrors
        );
      }
      const started = await startExaminationMarksReview(
        ctx,
        parsed.data.examinationId,
        parsed.data.reason
      );
      return NextResponse.json(
        { ok: true, data: started },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    if (actionCheck.data.action === "RETURN_FOR_CORRECTION") {
      assertNonPortalMarksReviewer(ctx);
      const parsed = examReturnForCorrectionSchema.safeParse({
        examinationId: id,
        reason: obj.reason,
      });
      if (!parsed.success) {
        return errorJson(
          parsed.error.issues[0]?.message ??
            "Please provide a valid return-for-correction reason.",
          400,
          parsed.error.flatten().fieldErrors
        );
      }
      const returned = await returnExaminationMarksForCorrection(
        ctx,
        parsed.data.examinationId,
        parsed.data.reason
      );
      return NextResponse.json(
        { ok: true, data: returned },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    // action === "RESUBMIT"
    assertNonPortalMarksCorrector(ctx);
    const parsed = examMarksSubmitSchema.safeParse({
      examinationId: id,
      reason: obj.reason,
    });
    if (!parsed.success) {
      return errorJson(
        parsed.error.issues[0]?.message ?? "Invalid marks resubmission payload.",
        400,
        parsed.error.flatten().fieldErrors
      );
    }
    const resubmitted = await resubmitReturnedExaminationMarks(
      ctx,
      parsed.data.examinationId,
      parsed.data.reason
    );
    return NextResponse.json(
      { ok: true, data: resubmitted },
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
      formatActionError(err, "Failed to process marks review action."),
      500
    );
  }
}
