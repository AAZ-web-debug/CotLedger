"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Eye, EyeOff, Lock, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          ...(mfaRequired ? { totpCode } : {}),
        }),
      });
      const data = await res.json();

      if (res.status === 202 && data.mfaRequired) {
        setMfaRequired(true);
        toast.info("Enter your 6-digit authenticator code");
        return;
      }

      if (!res.ok) {
        if (data.mfaRequired) setMfaRequired(true);
        setErrorMsg(data.error || "Sign in failed");
        return;
      }

      toast.success("Signed in successfully");
      router.push("/");
      router.refresh();
    } catch {
      setErrorMsg("Unable to connect to server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg-app)] p-4">
      <div className="w-full max-w-md surface-card p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-[var(--text-primary)]">
              CotLedger
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Every cot. Every tenant. Every payment.
            </p>
          </div>
        </div>

        <div className="mb-5 flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]">
          <Lock className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
          <span>Private Owner &amp; Family Administration Portal</span>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
          >
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]"
            >
              Email address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 text-sm text-[var(--text-primary)]"
              placeholder="owner@example.com"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] pl-3.5 pr-11 text-sm text-[var(--text-primary)]"
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {mfaRequired && (
            <div>
              <label
                htmlFor="login-totp"
                className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]"
              >
                Authenticator 6-digit code
              </label>
              <input
                id="login-totp"
                name="totpCode"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 text-sm tracking-widest text-[var(--text-primary)] tabular-nums"
                placeholder="000000"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn-primary h-11 w-full text-sm font-semibold"
          >
            {loading ? "Signing in..." : mfaRequired ? "Verify & Sign in" : "Sign in"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[var(--text-secondary)]">
          Invite-only portal. Family members must accept an invitation from the property owner.
        </p>
      </div>
    </main>
  );
}
