import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import { getExamMarkCorrectionHistory } from "@/lib/services/examination-marks-review";
import { isValidUuid, validateOptionalUuidParam } from "@/lib/validations/ids";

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
  request: Request,
  context: { params: Promise<{ id: string; markId: string }> }
) {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_VIEW);
    const { id, markId } = await context.params;
    if (!isValidUuid(id)) {
      return errorJson("Invalid examination identifier.", 400);
    }
    if (!isValidUuid(markId)) {
      return errorJson("Invalid mark identifier.", 400);
    }

    const { searchParams } = new URL(request.url);
    const subjectCheck = validateOptionalUuidParam(
      searchParams.get("examSubjectId"),
      "examSubjectId"
    );
    if (!subjectCheck.ok) {
      return errorJson(subjectCheck.message, 400);
    }

    const result = await getExamMarkCorrectionHistory(
      ctx,
      id,
      subjectCheck.value,
      markId
    );
    if (result.status === "NOT_FOUND") {
      return errorJson("Examination or mark record not found.", 404);
    }
    if (result.status === "FORBIDDEN") {
      return errorJson(
        "Forbidden: you do not have access to this examination's correction history.",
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
      formatActionError(err, "Failed to load mark correction history."),
      500
    );
  }
}
