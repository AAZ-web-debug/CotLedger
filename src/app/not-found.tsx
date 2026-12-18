import Link from "next/link";
import { Compass, Home } from "lucide-react";
import { CotLedgerLogo } from "@/components/brand/cotledger-logo";

export default function NotFoundPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="glass-elevated w-full max-w-md p-8 text-center animate-cot-in">
        <div className="mb-6 flex justify-center">
          <CotLedgerLogo size="md" />
        </div>
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]">
          <Compass className="h-7 w-7" aria-hidden="true" />
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--accent-ink)]">
          Error 404
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          This CotLedger page does not exist or may have moved. No financial or tenant records were affected.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Link
            href="/"
            className="glass-button-primary inline-flex h-10 items-center gap-2 px-4 text-xs font-semibold"
          >
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            Return to Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
