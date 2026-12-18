"use client";

import React, { useEffect, useState } from "react";
import {
  Download,
  FileText,
  Maximize2,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { StatusBadge, statusToVariant } from "@/components/ui/primitives";
import { formatFileSize, shortMimeLabel } from "@/lib/documents/client-validation";
import { PdfFullViewer } from "./pdf-renderer";

export interface DocumentViewerTarget {
  fileName: string;
  mimeType: string;
  fileSizeBytes?: number;
  categoryLabel?: string;
  status?: string;
  localFile?: File;
  previewUrl?: string;
  downloadUrl?: string;
}

export function DocumentViewerModal({
  target,
  onClose,
}: {
  target: DocumentViewerTarget | null;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "=" || e.key === "+") setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))));
      if (e.key === "-") setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
      if (e.key.toLowerCase() === "r") setRotation((r) => (r + 90) % 360);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target]);

  const handleClose = () => {
    setZoom(1);
    setRotation(0);
    onClose();
  };

  if (!target) return null;

  const isPdf = target.mimeType === "application/pdf";
  const isImage = target.mimeType.startsWith("image/");
  const pdfSource: File | string | null = target.localFile || target.previewUrl || null;

  return (
    <ModalDialog
      open={Boolean(target)}
      onClose={handleClose}
      title={target.fileName}
      subtitle={`${target.categoryLabel ? `${target.categoryLabel} · ` : ""}${shortMimeLabel(
        target.mimeType
      )}${target.fileSizeBytes ? ` · ${formatFileSize(target.fileSizeBytes)}` : ""}`}
      maxWidthClass="w-full max-w-4xl"
    >
      <div className="space-y-4">
        {/* Top Metadata & Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {target.status && (
              <StatusBadge
                label={target.status.replace(/_/g, " ")}
                variant={statusToVariant(target.status)}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isImage && (
              <>
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="glass-button-secondary inline-flex h-8 w-8 items-center justify-center"
                >
                  <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="px-1.5 text-xs font-medium tabular-nums">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="glass-button-secondary inline-flex h-8 w-8 items-center justify-center"
                >
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Rotate 90 degrees"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="glass-button-secondary inline-flex h-8 items-center gap-1 px-2.5 text-xs font-medium"
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Rotate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setRotation(0);
                  }}
                  className="glass-button-secondary inline-flex h-8 items-center gap-1 px-2.5 text-xs font-medium"
                >
                  <Maximize2 className="h-3 w-3" aria-hidden="true" />
                  Fit
                </button>
              </>
            )}

            {target.downloadUrl && (
              <a
                href={target.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="glass-button-primary inline-flex h-8 items-center gap-1.5 px-3 text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Open / Download
              </a>
            )}
          </div>
        </div>

        {/* Viewer Body */}
        {isImage && target.previewUrl ? (
          <div className="flex min-h-[340px] max-h-[65dvh] items-center justify-center overflow-auto rounded-2xl border border-[var(--glass-border)] bg-slate-950/5 p-4 dark:bg-black/45">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={target.previewUrl}
              alt={target.fileName}
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
                transition: "transform 160ms ease",
              }}
              className="max-h-[58dvh] max-w-full rounded-xl object-contain shadow-lg"
            />
          </div>
        ) : isPdf && pdfSource ? (
          <PdfFullViewer source={pdfSource} />
        ) : (
          <div className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-8 text-center">
            <FileText className="mb-3 h-10 w-10 text-[var(--accent-ink)]" aria-hidden="true" />
            <p className="text-sm font-semibold">{target.fileName}</p>
            <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
              Inline visual preview is not available for this file format ({target.mimeType}). Use Open / Download to view securely.
            </p>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
