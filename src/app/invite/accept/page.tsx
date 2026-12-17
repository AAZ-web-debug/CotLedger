"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Building2 } from "lucide-react";
import { toast } from "sonner";

function AcceptInviteForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }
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
      toast.success("Account activated! Welcome to CotLedger.");
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while activating account");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-md surface-card p-6 sm:p-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
          <Building2 className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-[var(--text-primary)]">
            Accept Family Invitation
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Set a strong password to activate your CotLedger account
          </p>
        </div>
      </div>

      {!token && (
        <p className="text-sm text-red-600">Missing invitation token in URL.</p>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {token && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="new-password"
              className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]"
            >
              New password (minimum 10 characters)
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              minLength={10}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 text-sm"
            />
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
              minLength={10}
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="btn-primary h-11 w-full text-sm font-semibold"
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
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg-app)] p-4">
      <Suspense fallback={<div className="text-sm text-[var(--text-secondary)]">Loading...</div>}>
        <AcceptInviteForm />
      </Suspense>
    </main>
  );
}
