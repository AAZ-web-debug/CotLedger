"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-[70dvh] items-center justify-center p-4">
      <div className="glass-elevated w-full max-w-md p-8 text-center animate-cot-in">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#B81D1D]/30 bg-[#B81D1D]/12 text-[var(--danger-ink)]">
          <AlertTriangle className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">
          Unable to display this screen
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          An unexpected error interrupted loading this view. Your persisted records remain safe. Try refreshing this section or returning to the dashboard.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={reset}
            className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
          <Link
            href="/"
            className="glass-button-secondary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-medium"
          >
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
