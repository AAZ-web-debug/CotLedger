"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  LogOut,
  Palette,
  Scale,
  ShieldCheck,
} from "lucide-react";
import {
  GlassCard,
  GlassTabs,
  MoneyText,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
} from "@/components/ui/primitives";
import { ConfirmDialog, ModalDialog } from "@/components/ui/modal-dialog";
import { InlineFieldError, notify } from "@/components/ui/feedback";
import { ThemeToggle } from "@/components/theme-toggle";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { rupeesToPaise } from "@/lib/money/paise";
import { fromCaughtError, readApiResponse } from "@/lib/errors/client-errors";

type SettingsSection = "appearance" | "property" | "policies" | "security";

export default function SettingsPage() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [me, setMe] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<SettingsSection>("appearance");

  // Property fields
  const [appName, setAppName] = useState("CotLedger");
  const [tagline, setTagline] = useState("");
  const [propName, setPropName] = useState("");
  const [address, setAddress] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");

  // Policy fields (versioned!)
  const [effectiveFrom, setEffectiveFrom] = useState(todayIST());
  const [monthlyRent, setMonthlyRent] = useState("2000");
  const [securityDeposit, setSecurityDeposit] = useState("5000");
  const [cleaningCharge, setCleaningCharge] = useState("250");
  const [minStayMonths, setMinStayMonths] = useState("6");
  const [noticeMonths, setNoticeMonths] = useState("1");
  const [toleranceDays, setToleranceDays] = useState("7");
  const [retentionDays, setRetentionDays] = useState("365");
  const [termsText, setTermsText] = useState("");
  const [policyNote, setPolicyNote] = useState("");
  const [policyPreviewOpen, setPolicyPreviewOpen] = useState(false);

  // MFA setup
  const [mfaSetup, setMfaSetup] = useState<{ secretBase32: string; otpauthUri: string } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [policyNoteError, setPolicyNoteError] = useState("");
  const [logoutAllOpen, setLogoutAllOpen] = useState(false);
  const [disableMfaOpen, setDisableMfaOpen] = useState(false);
  const [actionWorking, setActionWorking] = useState(false);

  async function loadSettings() {
    try {
      const [sRes, mRes] = await Promise.all([
        fetch("/api/settings"),
        fetch("/api/auth/me"),
      ]);
      const [sJson, mJson] = await Promise.all([sRes.json(), mRes.json()]);
      setData(sJson);
      setMe(mJson.user);
      if (sJson.property) {
        setAppName(sJson.property.appName);
        setTagline(sJson.property.tagline);
        setPropName(sJson.property.name);
        setAddress(sJson.property.address);
        setOwnerName(sJson.property.ownerName);
        setOwnerPhone(sJson.property.ownerPhone);
      }
      if (sJson.currentPolicy) {
        const p = sJson.currentPolicy;
        setMonthlyRent(String(p.monthlyRentPaise / 100));
        setSecurityDeposit(String(p.securityDepositPaise / 100));
        setCleaningCharge(String(p.cleaningChargePaise / 100));
        setMinStayMonths(String(p.minimumStayMonths));
        setNoticeMonths(String(p.noticePeriodMonths));
        setToleranceDays(String(p.noticeToleranceDays));
        setRetentionDays(String(p.documentRetentionDays));
        setTermsText(p.termsText);
      }
    } catch {
      notify.error("Failed to load settings");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadSettings();
    });
    return () => {
      active = false;
    };
  }, []);

  async function saveProperty(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          property: { appName, tagline, name: propName, address, ownerName, ownerPhone },
        }),
      });
      const parsed = await readApiResponse(res, "Only the owner can update property settings.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success("Property & branding saved");
      router.refresh();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    }
  }

  async function confirmPublishPolicy() {
    setActionWorking(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          financialPolicy: {
            effectiveFrom,
            monthlyRentPaise: rupeesToPaise(monthlyRent),
            securityDepositPaise: rupeesToPaise(securityDeposit),
            cleaningChargePaise: rupeesToPaise(cleaningCharge),
            minimumStayMonths: Number(minStayMonths),
            noticePeriodMonths: Number(noticeMonths),
            noticeToleranceDays: Number(toleranceDays),
            rentReminderLeadDays: 5,
            documentRetentionDays: Number(retentionDays),
            mandatoryDocuments: data.currentPolicy?.mandatoryDocuments || [
              "PHOTOGRAPH",
              "MASKED_AADHAAR",
              "COMPANY_ID",
            ],
            termsText,
            notes: policyNote.trim() || "Updated property policy",
          },
        }),
      });
      const parsed = await readApiResponse<{ newPolicy: { versionNumber: number } }>(
        res,
        "Only the owner can publish a new policy version."
      );
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        `Published Policy v${parsed.data.newPolicy.versionNumber}`,
        "Applies only to eligible future tenancies."
      );
      setPolicyPreviewOpen(false);
      setPolicyNote("");
      await loadSettings();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setActionWorking(false);
    }
  }

  async function startMfaSetup() {
    const res = await fetch("/api/auth/mfa");
    if (res.ok) {
      setMfaSetup(await res.json());
    }
  }

  async function toggleMfa(action: "enable" | "disable") {
    if (action === "enable" && mfaCode.trim().length !== 6) {
      notify.error("Enter 6-digit code", "Verify the 6-digit authenticator code first.");
      return;
    }
    setActionWorking(true);
    try {
      const res = await fetch("/api/auth/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, code: mfaCode }),
      });
      const parsed = await readApiResponse(res, "MFA configuration failed.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        action === "enable" ? "Two-factor authentication enabled" : "MFA disabled"
      );
      setDisableMfaOpen(false);
      setMfaSetup(null);
      setMfaCode("");
      await loadSettings();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setActionWorking(false);
    }
  }

  async function logoutAllSessions() {
    setActionWorking(true);
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allSessions: true }),
    });
    setLogoutAllOpen(false);
    router.push("/login");
    router.refresh();
  }

  if (loading || !data) return <SkeletonBlock className="h-64" />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace Configuration"
        title="Settings & Financial Policies"
        subtitle="Manage appearance, property branding, versioned financial policies, and account MFA security."
      />

      <GlassTabs
        ariaLabel="Settings categories"
        value={section}
        onChange={setSection}
        tabs={[
          { id: "appearance", label: "Appearance" },
          { id: "property", label: "Property & Branding" },
          { id: "policies", label: "Rental Policies" },
          { id: "security", label: "Account & Security" },
        ]}
      />

      {section === "appearance" && (
        <GlassCard className="space-y-4">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-[var(--accent-ink)]" aria-hidden="true" />
            <h2 className="heading-section">Theme &amp; Visual Preference</h2>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Switch between System automatic matching, Light pearl-glass mode, and Dark obsidian-indigo mode.
          </p>
          <ThemeToggle />
        </GlassCard>
      )}

      {section === "property" && (
        <GlassCard className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[var(--accent-ink)]" aria-hidden="true" />
              <h2 className="heading-section">Property &amp; Branding (Owner Only)</h2>
            </div>
            {me?.role !== "OWNER" && <StatusBadge label="Read only" variant="neutral" />}
          </div>
          <form onSubmit={saveProperty} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Application Name</label>
              <input value={appName} onChange={(e) => setAppName(e.target.value)} className="glass-input h-10 w-full px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Property Name</label>
              <input value={propName} onChange={(e) => setPropName(e.target.value)} className="glass-input h-10 w-full px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Tagline</label>
              <input value={tagline} onChange={(e) => setTagline(e.target.value)} className="glass-input h-10 w-full px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Address</label>
              <input value={address} onChange={(e) => setAddress(e.target.value)} className="glass-input h-10 w-full px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Owner Name</label>
              <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} className="glass-input h-10 w-full px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Owner Phone</label>
              <input value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} className="glass-input h-10 w-full px-3 text-sm" />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={me?.role !== "OWNER"}
                className="glass-button-primary px-4 py-2 text-xs font-semibold disabled:opacity-45"
              >
                Save Property Settings
              </button>
            </div>
          </form>
        </GlassCard>
      )}

      {section === "policies" && (
        <div className="space-y-5">
          <GlassCard className="space-y-4">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-[var(--accent-ink)]" aria-hidden="true" />
              <h2 className="heading-section">
                Publish New Financial Policy Version (Active: v{data.currentPolicy?.versionNumber ?? 1})
              </h2>
            </div>

            <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Policy edits create a new immutable version from the chosen effective date. Existing financial charges, settlements, and historical agreements are never altered retroactively.
              </span>
            </div>

            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (policyNote.trim().length < 3) {
                  setPolicyNoteError("Enter a change reason (at least 3 characters).");
                  return;
                }
                setPolicyNoteError("");
                setPolicyPreviewOpen(true);
              }}
              className="grid grid-cols-1 gap-4 sm:grid-cols-4"
            >
              <div>
                <label className="mb-1 block text-xs font-medium">Effective From</label>
                <input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} className="glass-input h-10 w-full px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Monthly Rent (₹)</label>
                <input inputMode="decimal" value={monthlyRent} onChange={(e) => setMonthlyRent(e.target.value)} className="glass-input h-10 w-full px-3 text-sm tabular-nums" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Security Deposit (₹)</label>
                <input inputMode="decimal" value={securityDeposit} onChange={(e) => setSecurityDeposit(e.target.value)} className="glass-input h-10 w-full px-3 text-sm tabular-nums" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Checkout Cleaning (₹)</label>
                <input inputMode="decimal" value={cleaningCharge} onChange={(e) => setCleaningCharge(e.target.value)} className="glass-input h-10 w-full px-3 text-sm tabular-nums" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Min Stay (Months)</label>
                <input inputMode="numeric" value={minStayMonths} onChange={(e) => setMinStayMonths(e.target.value)} className="glass-input h-10 w-full px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Notice (Months)</label>
                <input inputMode="numeric" value={noticeMonths} onChange={(e) => setNoticeMonths(e.target.value)} className="glass-input h-10 w-full px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Notice Tolerance (Days)</label>
                <input inputMode="numeric" value={toleranceDays} onChange={(e) => setToleranceDays(e.target.value)} className="glass-input h-10 w-full px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Doc Retention (Days)</label>
                <input inputMode="numeric" value={retentionDays} onChange={(e) => setRetentionDays(e.target.value)} className="glass-input h-10 w-full px-3 text-sm" />
              </div>
              <div className="sm:col-span-4">
                <label className="mb-1 block text-xs font-medium">Rental Terms &amp; Conditions</label>
                <textarea rows={5} value={termsText} onChange={(e) => setTermsText(e.target.value)} className="glass-input w-full p-3 text-xs" />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-medium">Version Change Reason *</label>
                <input
                  value={policyNote}
                  onChange={(e) => {
                    setPolicyNote(e.target.value);
                    if (policyNoteError) setPolicyNoteError("");
                  }}
                  placeholder="e.g. Annual rent revision for new tenancies"
                  className={`glass-input h-10 w-full px-3 text-sm ${
                    policyNoteError ? "!border-[#B81D1D]" : ""
                  }`}
                />
                <InlineFieldError message={policyNoteError} />
              </div>
              <div className="flex items-end justify-end">
                <button
                  type="submit"
                  disabled={me?.role !== "OWNER"}
                  className="glass-button-primary h-10 px-4 text-xs font-semibold disabled:opacity-45"
                >
                  Preview &amp; Publish Policy
                </button>
              </div>
            </form>
          </GlassCard>

          <GlassCard>
            <SectionHeader title="Policy Version History" subtitle="Immutable chronological policy archive" />
            <div className="mt-3 space-y-2">
              {(data.policyVersions || []).map((v: any) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-xs"
                >
                  <span>
                    <strong>v{v.versionNumber}</strong> (Effective{" "}
                    {formatIndianDate(v.effectiveFrom)}) · {v.notes || "—"}
                  </span>
                  <span className="tabular-nums">
                    Rent <MoneyText paise={v.monthlyRentPaise} /> · Deposit{" "}
                    <MoneyText paise={v.securityDepositPaise} /> · Cleaning{" "}
                    <MoneyText paise={v.cleaningChargePaise} />
                  </span>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      )}

      {section === "security" && (
        <GlassCard className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[var(--accent-ink)]" aria-hidden="true" />
              <h2 className="heading-section">Account Security &amp; Two-Factor Auth</h2>
            </div>
            <button
              type="button"
              onClick={() => setLogoutAllOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#B81D1D]/30 px-3 py-1.5 text-xs font-medium text-[var(--danger-ink)] hover:bg-[#B81D1D]/10"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Log out all sessions
            </button>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Signed in as <strong>{me?.email}</strong> ({me?.role}) · MFA:{" "}
            <strong>{me?.mfaEnabled ? "Enabled" : "Not enabled"}</strong>
          </p>
          {me?.mfaEnabled ? (
            <button
              type="button"
              onClick={() => setDisableMfaOpen(true)}
              className="glass-button-secondary px-3.5 py-2 text-xs font-medium"
            >
              Disable Authenticator MFA
            </button>
          ) : mfaSetup ? (
            <div className="space-y-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-4 text-xs">
              <p className="font-semibold">
                Add this secret key to Google Authenticator / 1Password:
              </p>
              <code className="block rounded-xl bg-[var(--bg-card)] p-2.5 font-mono text-xs select-all border border-[var(--border-subtle)]">
                {mfaSetup.secretBase32}
              </code>
              <div className="flex gap-2">
                <input
                  placeholder="Enter 6-digit code"
                  maxLength={6}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                  className="glass-input h-9 w-40 px-3 text-xs tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => toggleMfa("enable")}
                  className="glass-button-primary px-3.5 text-xs font-semibold"
                >
                  Verify &amp; Enable
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={startMfaSetup}
              className="glass-button-primary px-4 py-2 text-xs font-semibold"
            >
              Set up TOTP Authenticator (MFA)
            </button>
          )}
        </GlassCard>
      )}

      {/* Policy Version Confirmation Preview Modal */}
      <ModalDialog
        open={policyPreviewOpen}
        onClose={() => setPolicyPreviewOpen(false)}
        title="Confirm New Policy Version"
        subtitle="Existing charges and historical tenancies remain untouched"
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-4">
            <span className="text-[var(--text-secondary)]">Effective From:</span>
            <span className="font-semibold text-right">{formatIndianDate(effectiveFrom)}</span>
            <span className="text-[var(--text-secondary)]">Monthly Rent:</span>
            <span className="font-semibold text-right tabular-nums">₹{monthlyRent}</span>
            <span className="text-[var(--text-secondary)]">Security Deposit:</span>
            <span className="font-semibold text-right tabular-nums">₹{securityDeposit}</span>
            <span className="text-[var(--text-secondary)]">Checkout Cleaning:</span>
            <span className="font-semibold text-right tabular-nums">₹{cleaningCharge}</span>
            <span className="text-[var(--text-secondary)]">Reason:</span>
            <span className="font-semibold text-right">{policyNote}</span>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPolicyPreviewOpen(false)}
              className="glass-button-secondary px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmPublishPolicy}
              className="glass-button-primary px-4 py-2 text-xs font-semibold"
            >
              Publish Policy Version
            </button>
          </div>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={logoutAllOpen}
        onClose={() => setLogoutAllOpen(false)}
        onConfirm={() => void logoutAllSessions()}
        loading={actionWorking}
        title="Log Out From All Sessions"
        message="Invalidate every active login session across all browsers and mobile devices?"
        consequences={[
          "You will be signed out of this device and asked to sign in again.",
          "Any family or owner devices sharing this session will lose access immediately.",
        ]}
        confirmLabel="Log Out Everywhere"
        destructive
      />

      <ConfirmDialog
        open={disableMfaOpen}
        onClose={() => setDisableMfaOpen(false)}
        onConfirm={() => void toggleMfa("disable")}
        loading={actionWorking}
        title="Disable Two-Factor Authentication"
        message="Remove TOTP authenticator protection from your account?"
        consequences={[
          "Sign-in will require only email and password.",
          "You can re-enable MFA anytime from Security settings.",
        ]}
        confirmLabel="Disable MFA"
        destructive
      />
    </div>
  );
}
