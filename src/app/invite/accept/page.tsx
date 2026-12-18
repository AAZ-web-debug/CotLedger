"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { CotLedgerLogo } from "@/components/brand/cotledger-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { InlineFieldError, notify } from "@/components/ui/feedback";

function AcceptInviteForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (password.length < 10) {
      errs.password = "Use at least 10 characters for a strong account password.";
    }
    if (password !== confirm) {
      errs.confirm = "Confirmation password does not match.";
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/invite/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to activate account");
        return;
      }
      notify.success("Account activated", "Welcome to CotLedger.");
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while activating account. Please retry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="glass-elevated w-full max-w-md p-6 sm:p-8 animate-cot-in">
      <div className="mb-6 flex items-center justify-between">
        <CotLedgerLogo size="md" />
        <ThemeToggle compact />
      </div>

      <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
        Accept Family Invitation
      </h1>
      <p className="mt-1 mb-5 text-xs text-[var(--text-secondary)]">
        Set a strong password (minimum 10 characters) to activate your CotLedger workspace access.
      </p>

      {!token && (
        <div
          role="alert"
          className="mb-4 flex items-center gap-2 rounded-xl border border-[#B81D1D]/30 bg-[#B81D1D]/10 p-3 text-xs text-[var(--danger-ink)]"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Missing invitation token in URL.</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center gap-2 rounded-xl border border-[#B81D1D]/30 bg-[#B81D1D]/10 p-3 text-xs text-[var(--danger-ink)]"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {token && (
        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="new-password"
              className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]"
            >
              New password
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password)
                  setFieldErrors((p) => ({ ...p, password: "" }));
              }}
              className={`glass-input h-11 w-full px-3.5 text-sm ${
                fieldErrors.password ? "!border-[#B81D1D]" : ""
              }`}
            />
            <InlineFieldError message={fieldErrors.password} />
          </div>
          <div>
            <label
              htmlFor="confirm-password"
              className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]"
            >
              Confirm password
            </label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => {
                setConfirm(e.target.value);
                if (fieldErrors.confirm)
                  setFieldErrors((p) => ({ ...p, confirm: "" }));
              }}
              className={`glass-input h-11 w-full px-3.5 text-sm ${
                fieldErrors.confirm ? "!border-[#B81D1D]" : ""
              }`}
            />
            <InlineFieldError message={fieldErrors.confirm} />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="glass-button-primary h-11 w-full text-sm font-semibold"
          >
            {loading ? "Activating..." : "Activate Account"}
          </button>
        </form>
      )}
    </div>
  );
}

export default function InviteAcceptPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <Suspense fallback={<div className="text-sm text-[var(--text-secondary)]">Loading...</div>}>
        <AcceptInviteForm />
      </Suspense>
    </main>
  );
}
