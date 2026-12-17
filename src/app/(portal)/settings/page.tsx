"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, LogOut, ShieldCheck } from "lucide-react";
import { Card, MoneyText, PageHeader, SkeletonBlock } from "@/components/ui/primitives";
import { ThemeToggle } from "@/components/theme-toggle";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { rupeesToPaise } from "@/lib/money/paise";
import { toast } from "sonner";

export default function SettingsPage() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [me, setMe] = useState<any>(null);
  const [loading, setLoading] = useState(true);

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

  // MFA setup
  const [mfaSetup, setMfaSetup] = useState<{ secretBase32: string; otpauthUri: string } | null>(null);
  const [mfaCode, setMfaCode] = useState("");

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
      toast.error("Failed to load settings");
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
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        property: { appName, tagline, name: propName, address, ownerName, ownerPhone },
      }),
    });
    const json = await res.json();
    if (res.ok) {
      toast.success("Property & branding settings saved");
      router.refresh();
    } else {
      toast.error(json.error || "Only the owner can update property settings");
    }
  }

  async function saveNewPolicyVersion(e: React.FormEvent) {
    e.preventDefault();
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
          mandatoryDocuments: data.currentPolicy?.mandatoryDocuments || ["PHOTOGRAPH", "MASKED_AADHAAR", "COMPANY_ID"],
          termsText,
          notes: policyNote || "Updated property policy",
        },
      }),
    });
    const json = await res.json();
    if (res.ok) {
      toast.success(`Created Policy v${json.newPolicy.versionNumber} (historical tenancies unaffected)`);
      setPolicyNote("");
      loadSettings();
    } else {
      toast.error(json.error || "Only the owner can publish a new policy version");
    }
  }

  async function startMfaSetup() {
    const res = await fetch("/api/auth/mfa");
    if (res.ok) {
      setMfaSetup(await res.json());
    }
  }

  async function toggleMfa(action: "enable" | "disable") {
    const res = await fetch("/api/auth/mfa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, code: mfaCode }),
    });
    const json = await res.json();
    if (res.ok) {
      toast.success(action === "enable" ? "Two-factor authentication enabled" : "MFA disabled");
      setMfaSetup(null);
      setMfaCode("");
      loadSettings();
    } else {
      toast.error(json.error || "MFA update failed");
    }
  }

  async function logoutAllSessions() {
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allSessions: true }),
    });
    router.push("/login");
    router.refresh();
  }

  if (loading || !data) return <SkeletonBlock className="h-64" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings & Financial Policies"
        subtitle="Configure appearance, account security (MFA), property branding, and versioned financial policies"
      />

      {/* Appearance & Account Security */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="p-5 space-y-4">
          <h2 className="text-base font-semibold">Appearance &amp; Theme</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Choose System default, Light mode, or Dark mode. Your preference is saved across sessions.
          </p>
          <ThemeToggle />
        </Card>

        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-blue-600" aria-hidden="true" />
              <h2 className="text-base font-semibold">Account Security &amp; MFA</h2>
            </div>
            <button
              type="button"
              onClick={logoutAllSessions}
              className="inline-flex items-center gap-1 rounded-xl border border-red-500/30 px-3 py-1.5 text-xs font-medium text-red-600"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Log out all sessions
            </button>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Signed in as <strong>{me?.email}</strong> ({me?.role}) • MFA:{" "}
            <strong>{me?.mfaEnabled ? "Enabled" : "Not enabled"}</strong>
          </p>
          {me?.mfaEnabled ? (
            <button type="button" onClick={() => toggleMfa("disable")} className="rounded-xl border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium">
              Disable Authenticator MFA
            </button>
          ) : mfaSetup ? (
            <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-xs">
              <p className="font-semibold">Add this secret key to Google Authenticator / 1Password:</p>
              <code className="block rounded-lg bg-[var(--bg-card)] p-2 font-mono text-xs select-all">
                {mfaSetup.secretBase32}
              </code>
              <div className="flex gap-2">
                <input
                  placeholder="Enter 6-digit code"
                  maxLength={6}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                  className="h-9 w-40 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs tabular-nums"
                />
                <button type="button" onClick={() => toggleMfa("enable")} className="btn-primary px-3.5 text-xs font-semibold">
                  Verify &amp; Enable
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={startMfaSetup} className="btn-primary px-4 py-2 text-xs font-semibold">
              Set up TOTP Authenticator (MFA)
            </button>
          )}
        </Card>
      </div>

      {/* Property Branding (Owner) */}
      <Card className="p-5">
        <h2 className="mb-4 text-base font-semibold">Property &amp; Branding Settings (Owner Only)</h2>
        <form onSubmit={saveProperty} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Application Name</label>
            <input value={appName} onChange={(e) => setAppName(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Property Name</label>
            <input value={propName} onChange={(e) => setPropName(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Tagline</label>
            <input value={tagline} onChange={(e) => setTagline(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Address</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Owner Name</label>
            <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Owner Phone</label>
            <input value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <button type="submit" disabled={me?.role !== "OWNER"} className="btn-primary px-4 py-2 text-xs font-semibold">
              Save Property Settings
            </button>
          </div>
        </form>
      </Card>

      {/* Versioned Financial Policy */}
      <Card className="p-5 space-y-4">
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Financial policy changes create a new versioned record effective from the selected date. Existing charges, settlements, and active tenant policies are never altered retroactively.
          </span>
        </div>

        <form onSubmit={saveNewPolicyVersion} className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Effective From</label>
            <input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Monthly Rent (₹)</label>
            <input inputMode="decimal" value={monthlyRent} onChange={(e) => setMonthlyRent(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm tabular-nums" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Security Deposit (₹)</label>
            <input inputMode="decimal" value={securityDeposit} onChange={(e) => setSecurityDeposit(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm tabular-nums" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Checkout Cleaning (₹)</label>
            <input inputMode="decimal" value={cleaningCharge} onChange={(e) => setCleaningCharge(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm tabular-nums" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Min Stay (Months)</label>
            <input inputMode="numeric" value={minStayMonths} onChange={(e) => setMinStayMonths(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Notice (Months)</label>
            <input inputMode="numeric" value={noticeMonths} onChange={(e) => setNoticeMonths(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Notice Tolerance (Days)</label>
            <input inputMode="numeric" value={toleranceDays} onChange={(e) => setToleranceDays(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Doc Retention (Days)</label>
            <input inputMode="numeric" value={retentionDays} onChange={(e) => setRetentionDays(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div className="sm:col-span-4">
            <label className="mb-1 block text-xs font-medium">Rental Terms &amp; Conditions</label>
            <textarea rows={5} value={termsText} onChange={(e) => setTermsText(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-xs" />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-xs font-medium">Version Change Reason *</label>
            <input required minLength={3} value={policyNote} onChange={(e) => setPolicyNote(e.target.value)} placeholder="e.g. Annual rent revision for new tenancies" className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div className="flex items-end justify-end">
            <button type="submit" disabled={me?.role !== "OWNER"} className="btn-primary h-10 px-4 text-xs font-semibold">
              Publish New Policy Version
            </button>
          </div>
        </form>

        <div className="border-t border-[var(--border-subtle)] pt-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Policy Version History
          </h3>
          <div className="space-y-2">
            {(data.policyVersions || []).map((v: any) => (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-2.5 text-xs">
                <span>
                  <strong>v{v.versionNumber}</strong> (Effective {formatIndianDate(v.effectiveFrom)}) • {v.notes || "—"}
                </span>
                <span>
                  Rent <MoneyText paise={v.monthlyRentPaise} /> • Deposit <MoneyText paise={v.securityDepositPaise} /> • Cleaning <MoneyText paise={v.cleaningChargePaise} />
                </span>
              </div>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
}
