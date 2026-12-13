import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { DomainError, formatActionError } from "@/lib/db/status";
import {
  assertNonPortalExamRegistrar,
  bulkRegisterExamStudents,
  getEligibleExamStudents,
  getExamRegistrations,
  registerExamStudent,
} from "@/lib/services/examination-registration";
import { isSameOriginPostRequest } from "@/lib/services/security-policies";
import { isValidUuid, validateOptionalUuidParam } from "@/lib/validations/ids";
import {
  examRegisterBulkSchema,
  examRegisterSingleSchema,
} from "@/lib/validations/stage4d";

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
    const modeParam = (searchParams.get("mode") ?? searchParams.get("view") ?? "")
      .trim()
      .toLowerCase();

    if (modeParam && modeParam !== "eligible" && modeParam !== "registrations") {
      return errorJson("Invalid registration query mode.", 400);
    }

    const search = searchParams.get("search") ?? undefined;

    if (modeParam === "eligible") {
      const eligibleResult = await getEligibleExamStudents(ctx, id, { search });
      if (eligibleResult.status === "NOT_FOUND") {
        return errorJson("Examination record not found.", 404);
      }
      if (eligibleResult.status === "FORBIDDEN") {
        return errorJson(
          "Forbidden: you do not have access to this examination.",
          403
        );
      }
      return NextResponse.json(
        { ok: true, data: eligibleResult },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const statusParam = searchParams.get("status")?.trim().toUpperCase();
    if (
      statusParam &&
      statusParam !== "ALL" &&
      statusParam !== "REGISTERED" &&
      statusParam !== "CANCELLED"
    ) {
      return errorJson("Invalid registration status filter.", 400);
    }

    const batchCheck = validateOptionalUuidParam(
      searchParams.get("batchId"),
      "batchId"
    );
    if (!batchCheck.ok) {
      return errorJson(batchCheck.message, 400);
    }

    const rawPage = searchParams.get("page");
    const rawPageSize = searchParams.get("pageSize");
    const page = rawPage ? Number(rawPage) : 1;
    const pageSize = rawPageSize ? Number(rawPageSize) : 25;

    if (
      (rawPage && (!Number.isInteger(page) || page < 1)) ||
      (rawPageSize && (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50))
    ) {
      return errorJson("Invalid pagination parameters.", 400);
    }

    const result = await getExamRegistrations(ctx, id, {
      search,
      status: statusParam,
      batchId: batchCheck.value,
      page,
      pageSize,
    });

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
      formatActionError(err, "Failed to load examination registrations."),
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
      PERMISSIONS.EXAMINATIONS_REGISTER_STUDENTS
    );
    assertNonPortalExamRegistrar(ctx);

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

    const payloadObj = body as Record<string, unknown>;

    if ("studentIds" in payloadObj) {
      const bulkParsed = examRegisterBulkSchema.safeParse({
        studentIds: payloadObj.studentIds,
        examinationId: id,
      });
      if (!bulkParsed.success) {
        return errorJson(
          bulkParsed.error.issues[0]?.message ??
            "Please provide valid students for bulk registration.",
          400,
          bulkParsed.error.flatten().fieldErrors
        );
      }

      const summary = await bulkRegisterExamStudents(ctx, bulkParsed.data);
      return NextResponse.json(
        { ok: true, data: summary },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const singleParsed = examRegisterSingleSchema.safeParse({
      studentId: payloadObj.studentId,
      examinationId: id,
    });
    if (!singleParsed.success) {
      return errorJson(
        singleParsed.error.issues[0]?.message ??
          "Please select a valid student to register.",
        400,
        singleParsed.error.flatten().fieldErrors
      );
    }

    const registered = await registerExamStudent(ctx, singleParsed.data);
    return NextResponse.json(
      { ok: true, data: registered },
      {
        status: registered.mode === "CREATE" ? 201 : 200,
        headers: NO_STORE_HEADERS,
      }
    );
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return errorJson(err.message, err.statusCode);
    }
    if (err instanceof DomainError) {
      return errorJson(err.message, 400);
    }
    return errorJson(
      formatActionError(err, "Failed to register student(s) for examination."),
      500
    );
  }
}
