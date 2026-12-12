import "server-only";
import crypto from "node:crypto";
import type { DocumentOwnerType } from "@prisma/client";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
export {
  detectMagicMimeType,
  validateUploadBuffer,
  type VerifiedFileInfo,
} from "./validation";

export const PRIVATE_DOCUMENT_BUCKET =
  process.env.SUPABASE_PRIVATE_BUCKET || "private-institute-docs";

export function buildPrivateStoragePath(params: {
  instituteId: string;
  branchId: string;
  ownerType: DocumentOwnerType;
  ownerId: string;
  extension: string;
}): string {
  const uniqueId = crypto.randomUUID();
  return `institutes/${params.instituteId}/branches/${params.branchId}/${params.ownerType.toLowerCase()}/${params.ownerId}/${uniqueId}.${params.extension}`;
}

export async function uploadToPrivateBucket(params: {
  storagePath: string;
  buffer: Buffer;
  mimeType: string;
}) {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.storage
    .from(PRIVATE_DOCUMENT_BUCKET)
    .upload(params.storagePath, params.buffer, {
      contentType: params.mimeType,
      upsert: false,
    });

  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }
}

export async function createPrivateSignedUrl(
  storageBucket: string,
  storagePath: string,
  expiresInSeconds = 120
): Promise<string> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.storage
    .from(storageBucket)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? "Failed to create signed URL.");
  }

  return data.signedUrl;
}
