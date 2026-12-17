import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import { getPortalExaminationResultDetail } from "@/lib/services/examination-portal-results";
import { isValidUuid } from "@/lib/validations/ids";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

function errorJson(message: string, status: number) {
  return NextResponse.json(
    { ok: false, error: { message } },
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

    const result = await getPortalExaminationResultDetail(ctx, id);
    if (result.status === "NOT_FOUND") {
      return errorJson("Published examination result was not found.", 404);
    }
    if (result.status === "FORBIDDEN") {
      return errorJson(
        "Forbidden: you do not have access to this examination result.",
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
    if (err instanceof DomainError) {
      return errorJson(err.message, 400);
    }
    return errorJson(
      formatActionError(err, "Failed to load published examination result."),
      500
    );
  }
}
