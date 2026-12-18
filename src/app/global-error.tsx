"use client";

import React from "react";
import { RefreshCw } from "lucide-react";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center justify-center bg-[#F7F8FA] p-4 text-[#111827] dark:bg-[#09090B] dark:text-[#FAFAFA]">
        <div className="w-full max-w-md rounded-2xl border border-black/10 bg-white/80 p-8 text-center shadow-xl backdrop-blur-xl dark:border-white/10 dark:bg-zinc-900/80">
          <h1 className="text-xl font-semibold">CotLedger encountered a problem</h1>
          <p className="mt-2 text-sm opacity-75">
            Please retry loading the application. All saved database records remain untouched.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#1F1A71] px-4 text-xs font-semibold text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Reload CotLedger
          </button>
        </div>
      </body>
    </html>
  );
}
