import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import {
  canAccessBranch,
  canAccessStudentDocuments,
  hasNonPortalPermission,
} from "@/lib/auth/scope";
import { recordAuditLog } from "@/lib/audit/logger";
import { createPrivateSignedUrl } from "@/lib/storage/documents";
import { isValidUuid } from "@/lib/validations/ids";
import { DomainError } from "@/lib/db/status";
import { isSafeInstituteStoragePath } from "@/lib/services/security-policies";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.DOCUMENTS_VIEW);
    const { id } = await params;
    if (!isValidUuid(id)) {
      return NextResponse.json(
        { ok: false, error: { message: "Invalid document identifier." } },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const url = new URL(request.url);
    const redirectMode = url.searchParams.get("redirect") === "1";

    const doc = await prisma.documentRecord.findUnique({
      where: { id },
      select: {
        id: true,
        instituteId: true,
        branchId: true,
        ownerType: true,
        studentId: true,
        facultyId: true,
        staffId: true,
        category: true,
        fileName: true,
        storageBucket: true,
        storagePath: true,
        status: true,
        student: { select: { deletedAt: true } },
        faculty: { select: { staff: { select: { deletedAt: true } } } },
        staff: { select: { deletedAt: true } },
      },
    });

    const ownerDeleted =
      (doc?.ownerType === "STUDENT" && Boolean(doc.student?.deletedAt)) ||
      (doc?.ownerType === "FACULTY" && Boolean(doc.faculty?.staff?.deletedAt)) ||
      (doc?.ownerType === "STAFF" && Boolean(doc.staff?.deletedAt));

    if (
      !doc ||
      doc.status !== "ACTIVE" ||
      doc.instituteId !== ctx.instituteId ||
      ownerDeleted
    ) {
      return NextResponse.json(
        { ok: false, error: { message: "Document not found." } },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    // Enforce owner-type & ward/self/branch authorization without cross-role permission leakage
    if (doc.ownerType === "STUDENT") {
      if (!doc.studentId) {
        return NextResponse.json(
          { ok: false, error: { message: "Orphaned document record." } },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }
      const allowed = canAccessStudentDocuments(
        ctx,
        {
          instituteId: doc.instituteId,
          branchId: doc.branchId,
          studentId: doc.studentId,
        },
        ctx.instituteId
      );
      if (!allowed) {
        return NextResponse.json(
          { ok: false, error: { message: "Forbidden: unauthorized student document." } },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
    } else if (doc.ownerType === "FACULTY") {
      if (
        !hasNonPortalPermission(ctx, PERMISSIONS.FACULTY_VIEW) ||
        !hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_VIEW)
      ) {
        return NextResponse.json(
          { ok: false, error: { message: "Forbidden: faculty document access denied." } },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
      if (!canAccessBranch(ctx, doc.branchId)) {
        return NextResponse.json(
          { ok: false, error: { message: "Forbidden: cross-branch document access denied." } },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
    } else {
      if (
        !hasNonPortalPermission(ctx, PERMISSIONS.STAFF_VIEW) ||
        !hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_VIEW)
      ) {
        return NextResponse.json(
          { ok: false, error: { message: "Forbidden: staff document access denied." } },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
      if (!canAccessBranch(ctx, doc.branchId)) {
        return NextResponse.json(
          { ok: false, error: { message: "Forbidden: cross-branch document access denied." } },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
    }

    if (!isSafeInstituteStoragePath(doc.storagePath, ctx.instituteId)) {
      return NextResponse.json(
        { ok: false, error: { message: "Forbidden: invalid document storage scope." } },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const signedUrl = await createPrivateSignedUrl(
      doc.storageBucket,
      doc.storagePath,
      120
    );

    await recordAuditLog({
      ctx,
      branchId: doc.branchId,
      action: "DOCUMENT_ACCESSED",
      entityType: "DocumentRecord",
      entityId: doc.id,
      metadata: {
        ownerType: doc.ownerType,
        category: doc.category,
        fileName: doc.fileName,
      },
    });

    if (redirectMode) {
      return NextResponse.redirect(signedUrl, { headers: NO_STORE_HEADERS });
    }

    return NextResponse.json(
      {
        ok: true,
        data: {
          signedUrl,
          expiresInSeconds: 120,
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { ok: false, error: { message: err.message } },
        { status: err.statusCode, headers: NO_STORE_HEADERS }
      );
    }
    if (err instanceof DomainError) {
      return NextResponse.json(
        { ok: false, error: { message: err.message } },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }
    console.error("Document download error:", err);
    return NextResponse.json(
      { ok: false, error: { message: "Unable to generate download URL." } },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
