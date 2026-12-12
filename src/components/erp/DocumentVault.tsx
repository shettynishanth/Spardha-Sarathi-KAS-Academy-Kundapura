"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Upload,
} from "lucide-react";
import type { DocumentCategory, DocumentOwnerType } from "@prisma/client";
import { archiveDocumentAction } from "@/app/erp/students/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface DocumentSummaryItem {
  id: string;
  category: DocumentCategory;
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  createdAt: string;
}

interface DocumentVaultProps {
  ownerType: DocumentOwnerType;
  ownerId: string;
  documents: DocumentSummaryItem[];
  canUpload: boolean;
  canArchive: boolean;
}

const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  PROFILE_PHOTO: "Profile Photograph",
  IDENTITY_PROOF: "Identity Document",
  EDUCATIONAL_CERT: "Educational Certificate",
  OTHER: "Supporting Document",
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentVault({
  ownerType,
  ownerId,
  documents,
  canUpload,
  canArchive,
}: DocumentVaultProps) {
  const router = useRouter();
  const [category, setCategory] = useState<DocumentCategory>("IDENTITY_PROOF");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [archiveTarget, setArchiveTarget] =
    useState<DocumentSummaryItem | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setFeedback({ ok: false, message: "Please select a file first." });
      return;
    }

    setUploading(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("ownerType", ownerType);
      formData.append("ownerId", ownerId);
      formData.append("category", category);
      formData.append("title", title.trim() || file.name);

      const res = await fetch("/api/erp/documents/upload", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setFeedback({
          ok: false,
          message: json?.error?.message ?? "Upload failed.",
        });
        return;
      }

      setFeedback({
        ok: true,
        message: "Document securely uploaded to private storage.",
      });
      setTitle("");
      setFile(null);
      router.refresh();
    } catch {
      setFeedback({ ok: false, message: "Network error during file upload." });
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (docId: string) => {
    setFeedback(null);
    try {
      const res = await fetch(`/api/erp/documents/${docId}/download`);
      const json = await res.json();
      if (!res.ok || !json.ok || !json.data?.signedUrl) {
        setFeedback({
          ok: false,
          message: json?.error?.message ?? "Unable to generate download link.",
        });
        return;
      }
      window.open(json.data.signedUrl, "_blank", "noopener,noreferrer");
    } catch {
      setFeedback({ ok: false, message: "Failed to request secure document URL." });
    }
  };

  const confirmArchive = () => {
    if (!archiveTarget) return;
    const targetId = archiveTarget.id;
    startTransition(async () => {
      const res = await archiveDocumentAction(targetId);
      setArchiveTarget(null);
      setFeedback({
        ok: res.ok,
        message: res.message ?? (res.ok ? "Archived." : "Archive failed."),
      });
      if (res.ok) router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role={feedback.ok ? "status" : "alert"}
          className={`rounded-md border p-3.5 text-xs flex items-start gap-2 ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {canUpload && (
        <form
          onSubmit={handleUpload}
          className="rounded-md border border-slate-200 bg-slate-50 p-5 space-y-4"
        >
          <div className="text-sm font-bold text-navy-900">
            Upload Private Document
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="doc-category">Category</Label>
              <select
                id="doc-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              >
                <option value="PROFILE_PHOTO">Profile Photograph (JPG/PNG, max 2MB)</option>
                <option value="IDENTITY_PROOF">Identity Proof (PDF/Image, max 5MB)</option>
                <option value="EDUCATIONAL_CERT">Educational Document (PDF/Image, max 5MB)</option>
                <option value="OTHER">Other Supporting Doc (max 5MB)</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="doc-title">Document Title</Label>
              <Input
                id="doc-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Degree Mark Sheet"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="doc-file">Select File</Label>
              <Input
                id="doc-file"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </div>
          </div>
          <Button type="submit" size="sm" disabled={uploading}>
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Validating &amp; Uploading...
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" />
                Upload to Private Vault
              </>
            )}
          </Button>
        </form>
      )}

      <div className="rounded-md border border-slate-200 bg-white divide-y divide-slate-100">
        {documents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No active documents uploaded yet.
          </div>
        ) : (
          documents.map((doc) => (
            <div
              key={doc.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <FileText className="h-5 w-5 text-royal-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-navy-900 truncate">
                    {doc.title}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <Badge variant="navyOutline">
                      {CATEGORY_LABELS[doc.category]}
                    </Badge>
                    <span className="truncate max-w-[200px]">{doc.fileName}</span>
                    <span className="tabular-nums">
                      {formatFileSize(doc.fileSizeBytes)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleDownload(doc.id)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Signed View
                </Button>
                {canArchive && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-red-600 hover:text-red-700 hover:bg-red-50"
                    onClick={() => setArchiveTarget(doc)}
                  >
                    <Archive className="h-3.5 w-3.5" />
                    Archive
                  </Button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <Dialog open={Boolean(archiveTarget)} onOpenChange={() => setArchiveTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Archive Document?</DialogTitle>
            <DialogDescription>
              This hides &ldquo;{archiveTarget?.title}&rdquo; from active records while retaining the audit log.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setArchiveTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              disabled={isPending}
              onClick={confirmArchive}
            >
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm Archive
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
