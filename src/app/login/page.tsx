"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Eye, EyeOff, Lock, ShieldAlert } from "lucide-react";
import { CotLedgerLogo } from "@/components/brand/cotledger-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { InlineFieldError, notify } from "@/components/ui/feedback";
import { isValidOptionalEmail } from "@/lib/errors/client-errors";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!email.trim() || !isValidOptionalEmail(email)) {
      errs.email = "Enter a valid account email address.";
    }
    if (!password) {
      errs.password = "Enter your account password.";
    }
    if (mfaRequired && totpCode.trim().length < 6) {
      errs.totpCode = "Enter your 6-digit authenticator code.";
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          ...(mfaRequired ? { totpCode: totpCode.trim() } : {}),
        }),
      });
      const data = await res.json();

      if (res.status === 202 && data.mfaRequired) {
        setMfaRequired(true);
        notify.info("Two-factor authentication required", "Enter your 6-digit authenticator code.");
        return;
      }

      if (!res.ok) {
        if (data.mfaRequired) setMfaRequired(true);
        setErrorMsg(data.error || "Invalid email or password.");
        return;
      }

      notify.success("Signed in successfully");
      router.push("/");
      router.refresh();
    } catch {
      setErrorMsg("Unable to connect to CotLedger. Please check your network and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-dvh flex-col lg:flex-row">
      {/* Left Architectural Showcase (Desktop) */}
      <section
        aria-label="CotLedger overview"
        className="relative hidden lg:flex lg:w-[48%] xl:w-[50%] flex-col justify-between overflow-hidden p-10 xl:p-14 text-white"
        style={{
          background:
            "radial-gradient(circle at 18% 15%, rgba(69, 61, 189, 0.55) 0%, transparent 48%), radial-gradient(circle at 86% 85%, rgba(8, 112, 79, 0.32) 0%, transparent 45%), linear-gradient(155deg, #171357 0%, #1F1A71 48%, #0E0B34 100%)",
        }}
      >
        {/* Subtle Schematic Geometric Blueprint Illustration */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
          viewBox="0 0 800 900"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <pattern id="arch-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" stroke="rgba(255,255,255,0.28)" strokeWidth="0.7" />
            </pattern>
          </defs>
          <rect width="800" height="900" fill="url(#arch-grid)" />
          <rect x="90" y="180" width="260" height="190" rx="20" stroke="#C7CCFF" strokeWidth="1.4" />
          <rect x="380" y="180" width="280" height="190" rx="20" stroke="#C7CCFF" strokeWidth="1.4" />
          <rect x="90" y="405" width="570" height="150" rx="20" stroke="#34D399" strokeOpacity="0.65" strokeWidth="1.4" />
          <circle cx="220" cy="275" r="34" stroke="#E0E2FF" strokeWidth="1.2" />
          <circle cx="520" cy="275" r="34" stroke="#E0E2FF" strokeWidth="1.2" />
        </svg>

        <div className="relative z-10">
          <CotLedgerLogo size="lg" inverted />
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium backdrop-blur-md">
            <Lock className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            Private Family Property Workspace
          </span>
          <h2 className="text-3xl xl:text-4xl font-semibold tracking-tight leading-tight">
            Architectural clarity for cot-basis rental management.
          </h2>
          <p className="text-sm leading-relaxed text-indigo-100/80">
            Track occupancy across individual cots, anchor-day monthly billing cycles, equal-split
            electricity charges, refundable deposits, and notice-compliant final settlements in one
            private ledger.
          </p>

          <div className="grid grid-cols-1 gap-2.5 pt-2 text-xs text-indigo-100/90">
            {[
              "Individual joining-date rental cycles with month-end anchoring",
              "Separate deposit liability tracking & invoice-grade checkout",
              "Role-based family access with MFA & audit trails",
            ].map((point) => (
              <div key={point} className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
                <span>{point}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="relative z-10 text-xs text-indigo-200/70">
          Private administration portal — Talegaon Dabhade, Pune.
        </p>
      </section>

      {/* Right Authentication Surface */}
      <section className="relative flex flex-1 flex-col justify-between p-4 sm:p-8 lg:p-12">
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <CotLedgerLogo size="md" />
          </div>
          <div className="ml-auto">
            <ThemeToggle compact />
          </div>
        </div>

        <div className="mx-auto my-8 w-full max-w-md">
          <div className="glass-elevated p-6 sm:p-8 animate-cot-in">
            <div className="mb-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--accent-ink)]">
                Authorized Sign In
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                Welcome back
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Sign in with your invited owner or family member credentials to access CotLedger.
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#B81D1D]/30 bg-[#B81D1D]/10 p-3 text-xs text-[var(--danger-ink)]"
              >
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form noValidate onSubmit={handleSubmit} className="space-y-4">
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
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email)
                      setFieldErrors((p) => ({ ...p, email: "" }));
                  }}
                  aria-invalid={Boolean(fieldErrors.email)}
                  className={`glass-input h-11 w-full px-3.5 text-sm ${
                    fieldErrors.email ? "!border-[#B81D1D]" : ""
                  }`}
                  placeholder="owner@example.com"
                />
                <InlineFieldError message={fieldErrors.email} />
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
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password)
                        setFieldErrors((p) => ({ ...p, password: "" }));
                    }}
                    aria-invalid={Boolean(fieldErrors.password)}
                    className={`glass-input h-11 w-full pl-3.5 pr-11 text-sm ${
                      fieldErrors.password ? "!border-[#B81D1D]" : ""
                    }`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <InlineFieldError message={fieldErrors.password} />
              </div>

              {mfaRequired && (
                <div className="animate-cot-in">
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
                    className="glass-input h-11 w-full px-3.5 text-sm tracking-widest tabular-nums"
                    placeholder="000000"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="glass-button-primary mt-1 h-11 w-full text-sm font-semibold"
              >
                {loading
                  ? "Signing in..."
                  : mfaRequired
                  ? "Verify & Sign in"
                  : "Sign in to CotLedger"}
              </button>
            </form>

            <div className="mt-5 flex items-center gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-3.5 py-2.5 text-[11px] text-[var(--text-secondary)]">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--accent-ink)]" aria-hidden="true" />
              <span>
                Invite-only access. Family member accounts require a valid invitation from the
                property owner.
              </span>
            </div>
          </div>
        </div>

        <p className="text-center text-[11px] text-[var(--text-secondary)]">
          CotLedger · Private Residential Rental Ledger
        </p>
      </section>
    </main>
  );
}
