import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { runTenantDatabaseHealthCheck } from "@/lib/db/verification";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

export async function GET() {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.SETTINGS_MANAGE);
    const report = await runTenantDatabaseHealthCheck(prisma, ctx.instituteId);
    const healthy =
      report.configured &&
      report.connected &&
      report.missingTables.length === 0 &&
      report.missingEnums.length === 0 &&
      report.seedPrerequisitesOk;

    return NextResponse.json(
      { ok: healthy, data: report },
      { status: healthy ? 200 : 503, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { ok: false, error: { message: err.message } },
        { status: err.statusCode, headers: NO_STORE_HEADERS }
      );
    }
    console.error("ERP health check error:", err);
    return NextResponse.json(
      {
        ok: false,
        error: { message: "Database verification check failed." },
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}
