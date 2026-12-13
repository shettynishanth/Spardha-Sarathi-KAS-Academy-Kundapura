import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { canAccessBranch } from "@/lib/auth/scope";
import { DomainError, formatActionError } from "@/lib/db/status";
import { isSameOriginPostRequest } from "@/lib/services/security-policies";
import {
  assertNonPortalExamManager,
  createExaminationRecord,
  getExaminationDashboardSummary,
  queryExaminationDirectory,
} from "@/lib/services/examinations";
import { validateOptionalUuidParam } from "@/lib/validations/ids";
import { examinationCreateSchema } from "@/lib/validations/stage4d";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

function errorJson(message: string, status: number, fieldErrors?: Record<string, string[]>) {
  return NextResponse.json(
    {
      ok: false,
      error: { message, ...(fieldErrors ? { fieldErrors } : {}) },
    },
    { status, headers: NO_STORE_HEADERS }
  );
}

export async function GET(request: Request) {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_VIEW);
    const { searchParams } = new URL(request.url);

    const branchCheck = validateOptionalUuidParam(searchParams.get("branchId"), "branchId");
    const yearCheck = validateOptionalUuidParam(
      searchParams.get("academicYearId"),
      "academicYearId"
    );
    const courseCheck = validateOptionalUuidParam(searchParams.get("courseId"), "courseId");
    const batchCheck = validateOptionalUuidParam(searchParams.get("batchId"), "batchId");

    if (!branchCheck.ok) return errorJson(branchCheck.message, 400);
    if (!yearCheck.ok) return errorJson(yearCheck.message, 400);
    if (!courseCheck.ok) return errorJson(courseCheck.message, 400);
    if (!batchCheck.ok) return errorJson(batchCheck.message, 400);

    if (branchCheck.value && !canAccessBranch(ctx, branchCheck.value)) {
      return errorJson("Forbidden: you do not have access to this branch.", 403);
    }

    const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.min(50, Math.max(1, Number(searchParams.get("pageSize") ?? "20") || 20));
    const sortByParam = searchParams.get("sortBy");
    const sortBy =
      sortByParam === "createdAt" || sortByParam === "code" || sortByParam === "name"
        ? sortByParam
        : "startDate";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";

    const [summary, directory] = await Promise.all([
      getExaminationDashboardSummary(ctx, branchCheck.value),
      queryExaminationDirectory(ctx, {
        search: searchParams.get("search") ?? undefined,
        examType: searchParams.get("examType") ?? undefined,
        branchId: branchCheck.value,
        academicYearId: yearCheck.value,
        courseId: courseCheck.value,
        batchId: batchCheck.value,
        resultStatus: searchParams.get("resultStatus") ?? undefined,
        status: searchParams.get("status") ?? undefined,
        sortBy,
        sortOrder,
        page,
        pageSize,
      }),
    ]);

    return NextResponse.json(
      { ok: true, data: { summary, directory } },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return errorJson(err.message, err.statusCode);
    }
    return errorJson(
      formatActionError(err, "Failed to load examinations."),
      500
    );
  }
}

export async function POST(request: Request) {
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

    const ctx = await requireApiPermission(PERMISSIONS.EXAMINATIONS_MANAGE);
    assertNonPortalExamManager(ctx);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorJson("Invalid JSON request body.", 400);
    }

    const parsed = examinationCreateSchema.safeParse(body);
    if (!parsed.success) {
      return errorJson(
        "Please fix the highlighted examination fields.",
        400,
        parsed.error.flatten().fieldErrors
      );
    }

    const created = await createExaminationRecord(ctx, parsed.data);

    return NextResponse.json(
      { ok: true, data: created },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return errorJson(err.message, err.statusCode);
    }
    if (err instanceof DomainError) {
      return errorJson(err.message, 400);
    }
    return errorJson(
      formatActionError(err, "Failed to create examination."),
      500
    );
  }
}
