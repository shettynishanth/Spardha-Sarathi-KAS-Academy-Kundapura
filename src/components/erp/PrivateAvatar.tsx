"use client";

import { useState } from "react";

interface PrivateAvatarProps {
  name: string;
  photoDocumentId?: string | null;
  sizeClass?: string;
}

export function PrivateAvatar({
  name,
  photoDocumentId,
  sizeClass = "h-9 w-9 text-xs",
}: PrivateAvatarProps) {
  const [imgError, setImgError] = useState(false);

  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  if (photoDocumentId && !imgError) {
    return (
      <img
        src={`/api/erp/documents/${photoDocumentId}/download?redirect=1`}
        alt={name}
        onError={() => setImgError(true)}
        className={`${sizeClass} rounded-full object-cover border border-slate-200 shrink-0 bg-slate-100`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-navy-900 text-white font-semibold flex items-center justify-center shrink-0`}
      aria-hidden="true"
    >
      {initials || "?"}
    </div>
  );
}
