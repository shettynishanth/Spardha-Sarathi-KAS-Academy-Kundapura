import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import { getStudentPublishedExamResults } from "@/lib/services/examination-portal-results";
import { isValidUuid } from "@/lib/validations/ids";
import { portalStudentResultsQuerySchema } from "@/lib/validations/stage4d-phase6";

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
      return errorJson("Invalid student identifier.", 400);
    }

    const { searchParams } = new URL(request.url);
    const parsedQuery = portalStudentResultsQuerySchema.safeParse({
      studentId: id,
      search: searchParams.get("search") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
    });
    if (!parsedQuery.success) {
      return errorJson(
        parsedQuery.error.issues[0]?.message ??
          "Invalid student published results query parameters.",
        400,
        parsedQuery.error.flatten().fieldErrors
      );
    }

    const results = await getStudentPublishedExamResults(ctx, id, {
      search: parsedQuery.data.search,
      page: parsedQuery.data.page,
      pageSize: parsedQuery.data.pageSize,
    });

    if (results.status === "NOT_FOUND") {
      return errorJson("Student record not found.", 404);
    }
    if (results.status === "FORBIDDEN") {
      return errorJson(
        "Forbidden: you do not have permission to view this student's published results.",
        403
      );
    }

    return NextResponse.json(
      { ok: true, data: results },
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
      formatActionError(err, "Failed to load student published results."),
      500
    );
  }
}
