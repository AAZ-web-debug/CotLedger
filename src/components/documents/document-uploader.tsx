"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  Replace,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { StatusBadge, statusToVariant } from "@/components/ui/primitives";
import {
  ACCEPTED_DOCUMENT_EXTENSIONS,
  ACCEPTED_IMAGE_EXTENSIONS,
  DEFAULT_MAX_UPLOAD_BYTES,
  formatFileSize,
  shortMimeLabel,
  validateLocalDocumentFile,
} from "@/lib/documents/client-validation";
import { PdfThumbnail } from "./pdf-renderer";
import { DocumentViewerModal, type DocumentViewerTarget } from "./document-viewer-modal";

export type UploadItemStatus =
  | "VALIDATING"
  | "READY"
  | "INVALID"
  | "UPLOADING"
  | "UPLOADED"
  | "FAILED"
  | "PENDING_VERIFICATION"
  | "VERIFIED"
  | "REJECTED";

export interface ManagedDocumentItem {
  localId: string;
  category: string;
  label?: string;
  file?: File;
  objectUrl?: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  status: UploadItemStatus;
  progress?: number;
  error?: string;
  serverDocId?: string;
  maskedReference?: string;
  verificationStatus?: string;
}

export function xhrUploadTenantDocument(params: {
  file: File;
  tenantId: string;
  tenancyId?: string | null;
  category: string;
  maskedReference?: string | null;
  notes?: string | null;
  onProgress?: (percent: number) => void;
}): Promise<{ ok: true; document: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && params.onProgress) {
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
        params.onProgress(pct);
      }
    };

    xhr.onload = () => {
      let json: Record<string, unknown> = {};
      try {
        json = JSON.parse(xhr.responseText || "{}");
      } catch {}

      if (xhr.status >= 200 && xhr.status < 300) {
        params.onProgress?.(100);
        resolve({ ok: true, document: (json.document || json) as Record<string, unknown> });
      } else {
        resolve({
          ok: false,
          status: xhr.status,
          error:
            typeof json.error === "string"
              ? json.error
              : "Upload failed. Please verify the file and retry.",
        });
      }
    };

    xhr.onerror = () => {
      resolve({
        ok: false,
        status: 0,
        error: "Network error during upload. Check your connection and retry.",
      });
    };

    const fd = new FormData();
    fd.append("file", params.file);
    fd.append("tenantId", params.tenantId);
    if (params.tenancyId) fd.append("tenancyId", params.tenancyId);
    fd.append("category", params.category);
    if (params.maskedReference) fd.append("maskedReference", params.maskedReference);
    if (params.notes) fd.append("notes", params.notes);

    xhr.send(fd);
  });
}

function statusLabel(item: ManagedDocumentItem): string {
  switch (item.status) {
    case "VALIDATING":
      return "Validating...";
    case "READY":
      return "Selected locally";
    case "INVALID":
      return "Invalid file";
    case "UPLOADING":
      return `Uploading ${item.progress ?? 0}%`;
    case "UPLOADED":
      return "Uploaded";
    case "FAILED":
      return "Upload failed";
    case "PENDING_VERIFICATION":
      return "Pending verification";
    case "VERIFIED":
      return "Verified";
    case "REJECTED":
      return "Rejected";
  }
}

export function DocumentUploadZone({
  title,
  description,
  required = false,
  imagesOnly = false,
  multiple = false,
  allowCamera = true,
  cameraFacing = "environment",
  maxBytes = DEFAULT_MAX_UPLOAD_BYTES,
  items,
  onFilesValidated,
  onRemoveItem,
  onRetryItem,
  onReplaceItem,
}: {
  title: string;
  description?: string;
  required?: boolean;
  imagesOnly?: boolean;
  multiple?: boolean;
  allowCamera?: boolean;
  cameraFacing?: "user" | "environment";
  maxBytes?: number;
  items: ManagedDocumentItem[];
  onFilesValidated: (newItems: ManagedDocumentItem[], replaceLocalId?: string) => void;
  onRemoveItem: (localId: string) => void;
  onRetryItem?: (localId: string) => void;
  onReplaceItem?: (localId: string, item: ManagedDocumentItem) => void;
}) {
  const inputId = useId();
  const cameraInputId = useId();
  const replaceInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [validating, setValidating] = useState(false);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const [viewerTarget, setViewerTarget] = useState<DocumentViewerTarget | null>(null);

  // Track object URLs so we revoke when component unmounts
  const urlsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const tracked = urlsRef.current;
    return () => {
      tracked.forEach((u) => URL.revokeObjectURL(u));
      tracked.clear();
    };
  }, []);

  async function processFiles(fileList: FileList | File[], replacingId?: string) {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;

    setValidating(true);
    const created: ManagedDocumentItem[] = [];

    for (const file of arr) {
      const check = await validateLocalDocumentFile(file, { maxBytes, imagesOnly });
      const objectUrl = check.valid ? URL.createObjectURL(file) : undefined;
      if (objectUrl) urlsRef.current.add(objectUrl);

      created.push({
        localId: crypto.randomUUID(),
        category: items[0]?.category || "DOCUMENT",
        label: title,
        file,
        objectUrl,
        fileName: file.name,
        mimeType: check.detectedMime || file.type || "application/octet-stream",
        fileSizeBytes: file.size,
        status: check.valid ? "READY" : "INVALID",
        error: check.error,
      });
    }

    setValidating(false);
    if (replacingId && created[0] && onReplaceItem) {
      onReplaceItem(replacingId, created[0]);
    } else {
      onFilesValidated(created, replacingId);
    }
  }

  return (
    <div className="glass-panel p-4 space-y-3 transition-all duration-150">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">{title}</h3>
            <StatusBadge
              label={required ? "Required" : "Optional"}
              variant={required ? "info" : "neutral"}
              dot={false}
            />
          </div>
          {description && (
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{description}</p>
          )}
        </div>
        <span className="text-[10px] font-medium text-[var(--text-secondary)]">
          {imagesOnly ? "JPG, PNG, WebP" : "PDF, JPG, PNG, WebP"} · Max {formatFileSize(maxBytes)}
        </span>
      </div>

      {/* Hidden Accessible Inputs */}
      <input
        ref={fileInputRef}
        id={inputId}
        type="file"
        multiple={multiple}
        accept={imagesOnly ? ACCEPTED_IMAGE_EXTENSIONS : ACCEPTED_DOCUMENT_EXTENSIONS}
        className="sr-only"
        onChange={(e) => {
          if (e.target.files) void processFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {allowCamera && (
        <input
          ref={cameraInputRef}
          id={cameraInputId}
          type="file"
          accept="image/*"
          capture={cameraFacing}
          className="sr-only"
          onChange={(e) => {
            if (e.target.files) void processFiles(e.target.files);
            e.target.value = "";
          }}
        />
      )}
      <input
        ref={replaceInputRef}
        id={replaceInputId}
        type="file"
        accept={imagesOnly ? ACCEPTED_IMAGE_EXTENSIONS : ACCEPTED_DOCUMENT_EXTENSIONS}
        className="sr-only"
        onChange={(e) => {
          if (e.target.files && replaceTargetId) {
            void processFiles(e.target.files, replaceTargetId);
          }
          setReplaceTargetId(null);
          e.target.value = "";
        }}
      />

      {/* Selected / Uploaded File Cards */}
      {items.length > 0 && (
        <div className="space-y-2">
          {items.map((item) => {
            const isImage = item.mimeType.startsWith("image/") && item.objectUrl;
            const isPdf = item.mimeType === "application/pdf" && (item.file || item.objectUrl);
            const canPreview = Boolean((isImage || isPdf) && item.status !== "INVALID");

            return (
              <div
                key={item.localId}
                className={`flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between transition ${
                  item.status === "INVALID" || item.status === "FAILED"
                    ? "border-[#B81D1D]/40 bg-[#B81D1D]/8"
                    : "border-[var(--glass-border)] bg-[var(--glass-bg-subtle)]"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {/* Thumbnail Box */}
                  <button
                    type="button"
                    disabled={!canPreview}
                    onClick={() =>
                      canPreview &&
                      setViewerTarget({
                        fileName: item.fileName,
                        mimeType: item.mimeType,
                        fileSizeBytes: item.fileSizeBytes,
                        categoryLabel: title,
                        status: statusLabel(item),
                        localFile: item.file,
                        previewUrl: item.objectUrl,
                      })
                    }
                    aria-label={canPreview ? `Preview ${item.fileName}` : item.fileName}
                    className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[var(--glass-border)] bg-[var(--bg-card)] flex items-center justify-center group"
                  >
                    {isImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.objectUrl}
                        alt={item.fileName}
                        className="h-full w-full object-cover"
                      />
                    ) : isPdf && (item.file || item.objectUrl) ? (
                      <PdfThumbnail
                        source={item.file || item.objectUrl!}
                        alt={item.fileName}
                      />
                    ) : (
                      <FileText className="h-5 w-5 text-[var(--accent-ink)]" aria-hidden="true" />
                    )}
                    {canPreview && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition group-hover:opacity-100">
                        <Eye className="h-4 w-4 text-white" aria-hidden="true" />
                      </span>
                    )}
                  </button>

                  {/* Metadata + Progress / Error */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p
                        className="truncate text-xs font-semibold text-[var(--text-primary)] max-w-[200px] sm:max-w-[260px]"
                        title={item.fileName}
                      >
                        {item.fileName}
                      </p>
                      <StatusBadge
                        label={statusLabel(item)}
                        variant={
                          item.status === "INVALID" || item.status === "FAILED"
                            ? "danger"
                            : item.status === "UPLOADED" || item.status === "VERIFIED"
                              ? "success"
                              : item.status === "UPLOADING"
                                ? "warning"
                                : statusToVariant(item.status)
                        }
                      />
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {shortMimeLabel(item.mimeType)} · {formatFileSize(item.fileSizeBytes)}
                    </p>
                    {item.status === "UPLOADING" && (
                      <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                        <div
                          className="h-full rounded-full bg-[#1F1A71] dark:bg-indigo-400 transition-all duration-150"
                          style={{ width: `${item.progress ?? 0}%` }}
                        />
                      </div>
                    )}
                    {item.error && (
                      <p role="alert" className="flex items-center gap-1 text-[11px] font-medium text-[var(--danger-ink)]">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{item.error}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Controls */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {canPreview && (
                    <button
                      type="button"
                      onClick={() =>
                        setViewerTarget({
                          fileName: item.fileName,
                          mimeType: item.mimeType,
                          fileSizeBytes: item.fileSizeBytes,
                          categoryLabel: title,
                          status: statusLabel(item),
                          localFile: item.file,
                          previewUrl: item.objectUrl,
                        })
                      }
                      className="glass-button-secondary inline-flex h-8 items-center gap-1 px-2.5 text-[11px] font-medium"
                    >
                      <Eye className="h-3 w-3" aria-hidden="true" />
                      Preview
                    </button>
                  )}
                  {item.status === "FAILED" && onRetryItem && (
                    <button
                      type="button"
                      onClick={() => onRetryItem(item.localId)}
                      className="glass-button-primary inline-flex h-8 items-center gap-1 px-2.5 text-[11px] font-semibold"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      Retry
                    </button>
                  )}
                  {item.status !== "UPLOADING" && (
                    <button
                      type="button"
                      onClick={() => {
                        setReplaceTargetId(item.localId);
                        replaceInputRef.current?.click();
                      }}
                      className="glass-button-secondary inline-flex h-8 items-center gap-1 px-2.5 text-[11px] font-medium"
                    >
                      <Replace className="h-3 w-3" aria-hidden="true" />
                      Replace
                    </button>
                  )}
                  {item.status !== "UPLOADING" && (
                    <button
                      type="button"
                      onClick={() => {
                        if (item.objectUrl) {
                          URL.revokeObjectURL(item.objectUrl);
                          urlsRef.current.delete(item.objectUrl);
                        }
                        onRemoveItem(item.localId);
                      }}
                      aria-label={`Remove ${item.fileName}`}
                      className="inline-flex h-8 items-center gap-1 rounded-xl border border-[#B81D1D]/30 px-2.5 text-[11px] font-medium text-[var(--danger-ink)] hover:bg-[#B81D1D]/10"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Dropzone (shown when empty or multiple allowed) */}
      {(items.length === 0 || multiple) && (
        <div
          onClick={(e) => {
            if (!(e.target as HTMLElement).closest("button")) {
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files) void processFiles(e.dataTransfer.files);
          }}
          className={`group flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-5 text-center transition-all duration-150 cursor-pointer ${
            isDragging
              ? "border-[#1F1A71] bg-[#1F1A71]/10 shadow-[0_0_24px_-6px_rgba(31,26,113,0.4)] dark:border-indigo-400 dark:bg-indigo-400/12"
              : "border-[var(--border-subtle)] bg-[var(--glass-bg-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)]/40"
          }`}
        >
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--bg-card)] text-[var(--accent-ink)] shadow-xs transition group-hover:scale-105">
            {validating ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : items.some((i) => i.status === "READY" || i.status === "UPLOADED") ? (
              <CheckCircle2 className="h-5 w-5 text-[var(--success-ink)]" aria-hidden="true" />
            ) : (
              <UploadCloud className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <p className="text-xs font-medium text-[var(--text-primary)]">
            {validating
              ? "Validating file signature..."
              : items.length > 0 && multiple
                ? "Add another page or back side"
                : "Drag & drop file here, or browse"}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="glass-button-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[11px] font-medium"
            >
              Browse Device
            </button>
            {allowCamera && (
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="glass-button-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[11px] font-medium"
              >
                <Camera className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                Use Camera
              </button>
            )}
          </div>
        </div>
      )}

      <DocumentViewerModal
        target={viewerTarget}
        onClose={() => setViewerTarget(null)}
      />
    </div>
  );
}
