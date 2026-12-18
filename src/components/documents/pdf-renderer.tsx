"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

type PdfJsModule = typeof import("pdfjs-dist");

let pdfjsPromise: Promise<PdfJsModule> | null = null;

async function getPdfJs(): Promise<PdfJsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist/build/pdf.min.mjs").then((mod) => {
      const pdfjs = mod as unknown as PdfJsModule;
      if (pdfjs.GlobalWorkerOptions) {
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      }
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

export function PdfThumbnail({
  source,
  alt,
}: {
  source: File | string;
  alt: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    let loadingTask: any = null;

    Promise.resolve().then(async () => {
      try {
        setStatus("loading");
        const pdfjs = await getPdfJs();
        const data =
          source instanceof File
            ? { data: new Uint8Array(await source.arrayBuffer()) }
            : { url: source };

        loadingTask = pdfjs.getDocument(data);
        const doc = await loadingTask.promise;
        if (cancelled) return;
        const page = await doc.getPage(1);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const targetWidth = 180;
        const scale = targetWidth / Math.max(1, baseViewport.width);
        const viewport = page.getViewport({ scale });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        await page.render({ canvasContext: ctx, canvas, viewport }).promise;
        if (!cancelled) setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    });

    return () => {
      cancelled = true;
      try {
        loadingTask?.destroy?.();
      } catch {}
    };
  }, [source]);

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-slate-900/5 dark:bg-black/30">
      <canvas
        ref={canvasRef}
        aria-label={alt}
        className={`max-h-full max-w-full object-contain transition-opacity duration-200 ${
          status === "ready" ? "opacity-100" : "opacity-0"
        }`}
      />
      {status === "loading" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-[10px] text-[var(--text-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-ink)]" aria-hidden="true" />
          <span>Rendering</span>
        </div>
      )}
      {status === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-[10px] text-[var(--text-secondary)]">
          <FileText className="h-5 w-5 text-[var(--accent-ink)]" aria-hidden="true" />
          <span>PDF</span>
        </div>
      )}
    </div>
  );
}

export function PdfFullViewer({ source }: { source: File | string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState(1);
  const [pageNum, setPageNum] = useState(1);
  const [zoomMode, setZoomMode] = useState<"fit" | number>("fit");
  const [rendering, setRendering] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: any = null;

    Promise.resolve().then(async () => {
      try {
        setRendering(true);
        setErrorMsg(null);
        const pdfjs = await getPdfJs();
        const data =
          source instanceof File
            ? { data: new Uint8Array(await source.arrayBuffer()) }
            : { url: source };
        loadingTask = pdfjs.getDocument(data);
        const doc = await loadingTask.promise;
        if (cancelled) return;
        setPdfDoc(doc);
        setNumPages(doc.numPages || 1);
        setPageNum(1);
      } catch {
        if (!cancelled) {
          setErrorMsg("Could not render PDF preview in browser. You can still download the document.");
          setRendering(false);
        }
      }
    });

    return () => {
      cancelled = true;
      try {
        loadingTask?.destroy?.();
      } catch {}
    };
  }, [source]);

  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    let renderTask: any = null;

    Promise.resolve().then(async () => {
      try {
        setRendering(true);
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;

        const base = page.getViewport({ scale: 1 });
        const containerWidth = Math.max(320, (containerRef.current?.clientWidth || 720) - 32);
        const scale =
          zoomMode === "fit"
            ? Math.min(2.2, containerWidth / Math.max(1, base.width))
            : zoomMode;

        const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
        const viewport = page.getViewport({ scale: scale * dpr });
        const cssViewport = page.getViewport({ scale });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.style.width = `${Math.ceil(cssViewport.width)}px`;
        canvas.style.height = `${Math.ceil(cssViewport.height)}px`;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        renderTask = page.render({ canvasContext: ctx, canvas, viewport });
        await renderTask.promise;
        if (!cancelled) setRendering(false);
      } catch {
        if (!cancelled) setRendering(false);
      }
    });

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel?.();
      } catch {}
    };
  }, [pdfDoc, pageNum, zoomMode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setPageNum((p) => Math.min(numPages, p + 1));
      if (e.key === "ArrowLeft") setPageNum((p) => Math.max(1, p - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [numPages]);

  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-3 py-2 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={pageNum <= 1}
            onClick={() => setPageNum((p) => Math.max(1, p - 1))}
            aria-label="Previous PDF page"
            className="glass-button-secondary inline-flex h-8 w-8 items-center justify-center disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="px-2 font-medium tabular-nums">
            Page {pageNum} of {numPages}
          </span>
          <button
            type="button"
            disabled={pageNum >= numPages}
            onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
            aria-label="Next PDF page"
            className="glass-button-secondary inline-flex h-8 w-8 items-center justify-center disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() =>
              setZoomMode((z) => {
                const cur = z === "fit" ? 1.1 : z;
                return Math.max(0.5, Number((cur - 0.2).toFixed(2)));
              })
            }
            className="glass-button-secondary inline-flex h-8 w-8 items-center justify-center"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setZoomMode("fit")}
            className={`glass-button-secondary inline-flex h-8 items-center gap-1 px-2.5 text-[11px] font-medium ${
              zoomMode === "fit" ? "ring-1 ring-[var(--accent-border)]" : ""
            }`}
          >
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
            Fit Width
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() =>
              setZoomMode((z) => {
                const cur = z === "fit" ? 1.1 : z;
                return Math.min(2.5, Number((cur + 0.2).toFixed(2)));
              })
            }
            className="glass-button-secondary inline-flex h-8 w-8 items-center justify-center"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Viewport */}
      <div
        ref={containerRef}
        className="relative flex min-h-[380px] max-h-[65dvh] w-full items-start justify-center overflow-auto rounded-2xl border border-[var(--glass-border)] bg-slate-900/5 p-4 dark:bg-black/40"
      >
        {rendering && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[var(--glass-bg)]/70 backdrop-blur-xs">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-ink)]" aria-hidden="true" />
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Rendering page {pageNum}...
            </span>
          </div>
        )}
        {errorMsg ? (
          <div className="flex h-64 items-center justify-center px-4 text-center text-xs text-[var(--danger-ink)]">
            {errorMsg}
          </div>
        ) : (
          <canvas ref={canvasRef} className="rounded-lg shadow-md" />
        )}
      </div>
    </div>
  );
}
