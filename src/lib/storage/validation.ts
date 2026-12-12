import type { DocumentCategory } from "@prisma/client";

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_DOC_BYTES = 5 * 1024 * 1024; // 5 MB

export interface VerifiedFileInfo {
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  extension: "jpg" | "png" | "webp" | "pdf";
}

export function detectMagicMimeType(buffer: Buffer): VerifiedFileInfo | null {
  if (buffer.length < 12) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }

  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: "image/png", extension: "png" };
  }

  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mimeType: "image/webp", extension: "webp" };
  }

  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { mimeType: "application/pdf", extension: "pdf" };
  }

  return null;
}

export function validateUploadBuffer(
  buffer: Buffer,
  category: DocumentCategory
): { ok: true; file: VerifiedFileInfo } | { ok: false; message: string } {
  if (buffer.length === 0) {
    return { ok: false, message: "Uploaded file is empty." };
  }

  const maxBytes = category === "PROFILE_PHOTO" ? MAX_PHOTO_BYTES : MAX_DOC_BYTES;
  if (buffer.length > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      message: `File exceeds the maximum allowed size of ${maxMb} MB.`,
    };
  }

  const detected = detectMagicMimeType(buffer);
  if (!detected) {
    return {
      ok: false,
      message:
        "Unsupported or invalid file format. Only JPEG, PNG, WEBP, and PDF files are permitted.",
    };
  }

  if (category === "PROFILE_PHOTO" && detected.mimeType === "application/pdf") {
    return {
      ok: false,
      message: "Profile photographs must be JPEG, PNG, or WEBP images.",
    };
  }

  return { ok: true, file: detected };
}
