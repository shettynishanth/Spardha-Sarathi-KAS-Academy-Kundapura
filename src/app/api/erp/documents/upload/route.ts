import { NextResponse } from "next/server";
import type { DocumentCategory, DocumentOwnerType } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { canAccessBranch, hasNonPortalPermission } from "@/lib/auth/scope";
import { recordAuditLog } from "@/lib/audit/logger";
import {
  buildPrivateStoragePath,
  PRIVATE_DOCUMENT_BUCKET,
  uploadToPrivateBucket,
  validateUploadBuffer,
} from "@/lib/storage/documents";
import { MAX_DOC_BYTES, MAX_PHOTO_BYTES } from "@/lib/storage/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/validations/ids";
import { DomainError } from "@/lib/db/status";
import {
  isSameOriginPostRequest,
  sanitizeDisplayFileName,
} from "@/lib/services/security-policies";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

const VALID_CATEGORIES: DocumentCategory[] = [
  "PROFILE_PHOTO",
  "IDENTITY_PROOF",
  "EDUCATIONAL_CERT",
  "OTHER",
];

const VALID_OWNERS: DocumentOwnerType[] = ["STUDENT", "FACULTY", "STAFF"];

export async function POST(request: Request) {
  try {
    if (
      !isSameOriginPostRequest({
        originHeader: request.headers.get("origin"),
        refererHeader: request.headers.get("referer"),
        hostHeader: request.headers.get("host"),
        forwardedHostHeader: request.headers.get("x-forwarded-host"),
        configuredAppUrl: process.env.NEXT_PUBLIC_APP_URL,
      })
    ) {
      return NextResponse.json(
        { ok: false, error: { message: "Forbidden: cross-origin upload rejected." } },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const ctx = await requireApiPermission(PERMISSIONS.DOCUMENTS_UPLOAD);
    const formData = await request.formData();

    const file = formData.get("file");
    const ownerType = String(formData.get("ownerType") ?? "") as DocumentOwnerType;
    const ownerId = String(formData.get("ownerId") ?? "").trim();
    const category = String(formData.get("category") ?? "") as DocumentCategory;
    const title = String(formData.get("title") ?? "").trim();

    if (!(file instanceof File)) {
      return NextResponse.json(
        { ok: false, error: { message: "Please select a file to upload." } },
        { status: 400 }
      );
    }

    if (!VALID_OWNERS.includes(ownerType) || !isValidUuid(ownerId)) {
      return NextResponse.json(
        { ok: false, error: { message: "Valid ownerType and ownerId are required." } },
        { status: 400 }
      );
    }

    if (!VALID_CATEGORIES.includes(category)) {
      return NextResponse.json(
        { ok: false, error: { message: "Invalid document category." } },
        { status: 400 }
      );
    }

    const maxBytes = category === "PROFILE_PHOTO" ? MAX_PHOTO_BYTES : MAX_DOC_BYTES;
    if (file.size === 0) {
      return NextResponse.json(
        { ok: false, error: { message: "Uploaded file is empty." } },
        { status: 400 }
      );
    }
    if (file.size > maxBytes) {
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      return NextResponse.json(
        {
          ok: false,
          error: { message: `File exceeds the maximum allowed size of ${maxMb} MB.` },
        },
        { status: 400 }
      );
    }

    // Resolve owner & verify institute/branch authorization
    let branchId = "";
    let studentId: string | null = null;
    let facultyId: string | null = null;
    let staffId: string | null = null;

    if (ownerType === "STUDENT") {
      if (!hasNonPortalPermission(ctx, PERMISSIONS.STUDENTS_MANAGE)) {
        return NextResponse.json(
          { ok: false, error: { message: "Forbidden: cannot upload student documents." } },
          { status: 403 }
        );
      }
      const student = await prisma.student.findUnique({
        where: { id: ownerId },
        select: { id: true, instituteId: true, branchId: true, deletedAt: true },
      });
      if (!student || student.deletedAt || student.instituteId !== ctx.instituteId) {
        return NextResponse.json(
          { ok: false, error: { message: "Student record not found." } },
          { status: 404 }
        );
      }
      if (!canAccessBranch(ctx, student.branchId)) {
        return NextResponse.json(
          { ok: false, error: { message: "Forbidden: cross-branch upload denied." } },
          { status: 403 }
        );
      }
      branchId = student.branchId;
      studentId = student.id;
    } else if (ownerType === "FACULTY") {
      if (!hasNonPortalPermission(ctx, PERMISSIONS.FACULTY_MANAGE)) {
        return NextResponse.json(
          { ok: false, error: { message: "Forbidden: cannot upload faculty documents." } },
          { status: 403 }
        );
      }
      const faculty = await prisma.faculty.findUnique({
        where: { id: ownerId },
        select: {
          id: true,
          staffId: true,
          instituteId: true,
          branchId: true,
          staff: { select: { deletedAt: true } },
        },
      });
      if (
        !faculty ||
        faculty.staff.deletedAt ||
        faculty.instituteId !== ctx.instituteId
      ) {
        return NextResponse.json(
          { ok: false, error: { message: "Faculty record not found." } },
          { status: 404 }
        );
      }
      if (!canAccessBranch(ctx, faculty.branchId)) {
        return NextResponse.json(
          { ok: false, error: { message: "Forbidden: cross-branch upload denied." } },
          { status: 403 }
        );
      }
      branchId = faculty.branchId;
      facultyId = faculty.id;
      staffId = faculty.staffId;
    } else {
      if (!hasNonPortalPermission(ctx, PERMISSIONS.STAFF_MANAGE)) {
        return NextResponse.json(
          { ok: false, error: { message: "Forbidden: cannot upload staff documents." } },
          { status: 403 }
        );
      }
      const staff = await prisma.staff.findUnique({
        where: { id: ownerId },
        select: { id: true, instituteId: true, branchId: true, deletedAt: true },
      });
      if (!staff || staff.deletedAt || staff.instituteId !== ctx.instituteId) {
        return NextResponse.json(
          { ok: false, error: { message: "Staff record not found." } },
          { status: 404 }
        );
      }
      if (!canAccessBranch(ctx, staff.branchId)) {
        return NextResponse.json(
          { ok: false, error: { message: "Forbidden: cross-branch upload denied." } },
          { status: 403 }
        );
      }
      branchId = staff.branchId;
      staffId = staff.id;
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validation = validateUploadBuffer(buffer, category);
    if (!validation.ok) {
      return NextResponse.json(
        { ok: false, error: { message: validation.message } },
        { status: 400 }
      );
    }

    const storagePath = buildPrivateStoragePath({
      instituteId: ctx.instituteId,
      branchId,
      ownerType,
      ownerId,
      extension: validation.file.extension,
    });

    const safeFileName = sanitizeDisplayFileName(file.name);
    const safeTitle = (title || safeFileName).slice(0, 120);

    await uploadToPrivateBucket({
      storagePath,
      buffer,
      mimeType: validation.file.mimeType,
    });

    let doc;
    try {
      doc = await prisma.$transaction(async (tx) => {
        const created = await tx.documentRecord.create({
          data: {
            instituteId: ctx.instituteId,
            branchId,
            ownerType,
            studentId,
            facultyId,
            staffId,
            category,
            title: safeTitle,
            fileName: safeFileName,
            mimeType: validation.file.mimeType,
            fileSizeBytes: buffer.length,
            storageBucket: PRIVATE_DOCUMENT_BUCKET,
            storagePath,
            status: "ACTIVE",
            uploadedById: ctx.userId,
          },
        });

        if (category === "PROFILE_PHOTO") {
          if (ownerType === "STUDENT" && studentId) {
            await tx.student.update({
              where: { id: studentId },
              data: { photoDocumentId: created.id },
            });
          } else if (staffId) {
            await tx.staff.update({
              where: { id: staffId },
              data: { photoDocumentId: created.id },
            });
          }
        }

        return created;
      });
    } catch (txErr) {
      try {
        await createSupabaseAdminClient()
          .storage.from(PRIVATE_DOCUMENT_BUCKET)
          .remove([storagePath]);
      } catch (cleanupErr) {
        console.error("Failed to remove orphaned storage upload:", cleanupErr);
      }
      throw txErr;
    }

    await recordAuditLog({
      ctx,
      branchId,
      action: "DOCUMENT_UPLOADED",
      entityType: "DocumentRecord",
      entityId: doc.id,
      metadata: {
        ownerType,
        ownerId,
        category,
        mimeType: doc.mimeType,
        fileSizeBytes: doc.fileSizeBytes,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        data: {
          id: doc.id,
          title: doc.title,
          category: doc.category,
          mimeType: doc.mimeType,
          fileSizeBytes: doc.fileSizeBytes,
        },
      },
      { status: 201, headers: NO_STORE_HEADERS }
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
    console.error("Document upload error:", err);
    return NextResponse.json(
      { ok: false, error: { message: "Document upload failed." } },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
