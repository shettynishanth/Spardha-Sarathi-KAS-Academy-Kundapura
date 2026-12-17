import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import {
  assertNonPortalResultsReviewer,
  calculateExaminationResults,
  getExaminationResultsPreview,
} from "@/lib/services/examination-results";
import { isSameOriginPostRequest } from "@/lib/services/security-policies";
import { isValidUuid } from "@/lib/validations/ids";
import {
  calculateExamResultsSchema,
  examResultsPreviewQuerySchema,
} from "@/lib/validations/stage4d-phase5-results";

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
    assertNonPortalResultsReviewer(ctx);

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return errorJson("Invalid examination identifier.", 400);
    }

    const { searchParams } = new URL(request.url);
    const parsedQuery = examResultsPreviewQuerySchema.safeParse({
      examinationId: id,
      search: searchParams.get("search") ?? undefined,
      batchId: searchParams.get("batchId") ?? undefined,
      outcome: searchParams.get("outcome") ?? undefined,
      sortBy: searchParams.get("sortBy") ?? undefined,
      sortOrder: searchParams.get("sortOrder") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
    });

    if (!parsedQuery.success) {
      return errorJson(
        parsedQuery.error.issues[0]?.message ??
          "Invalid results preview query parameters.",
        400,
        parsedQuery.error.flatten().fieldErrors
      );
    }

    const preview = await getExaminationResultsPreview(ctx, id, {
      search: parsedQuery.data.search,
      batchId: parsedQuery.data.batchId,
      outcome: parsedQuery.data.outcome,
      sortBy: parsedQuery.data.sortBy,
      sortOrder: parsedQuery.data.sortOrder,
      page: parsedQuery.data.page,
      pageSize: parsedQuery.data.pageSize,
    });

    if (preview.status === "NOT_FOUND") {
      return errorJson("Examination record not found.", 404);
    }
    if (preview.status === "FORBIDDEN") {
      return errorJson(
        "Forbidden: you do not have access to preview results for this examination.",
        403
      );
    }

    return NextResponse.json(
      { ok: true, data: preview },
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
      formatActionError(err, "Failed to load examination results preview."),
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

    const ctx = await requireApiPermission(
      PERMISSIONS.EXAMINATIONS_RESULTS_REVIEW
    );
    assertNonPortalResultsReviewer(ctx);

    const { id } = await context.params;
    if (!isValidUuid(id)) {
      return errorJson("Invalid examination identifier.", 400);
    }

    let rawReason: unknown = undefined;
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
        rawReason = (parsedBody as Record<string, unknown>).reason;
      }
    }

    const parsed = calculateExamResultsSchema.safeParse({
      examinationId: id,
      reason: rawReason,
    });
    if (!parsed.success) {
      return errorJson(
        parsed.error.issues[0]?.message ?? "Invalid calculation payload.",
        400,
        parsed.error.flatten().fieldErrors
      );
    }

    const calculated = await calculateExaminationResults(
      ctx,
      parsed.data.examinationId,
      parsed.data.reason
    );

    return NextResponse.json(
      { ok: true, data: calculated },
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
      formatActionError(err, "Failed to calculate examination results."),
      500
    );
  }
}
