"use client";

import React, { useEffect, useState } from "react";
import { Copy, ShieldAlert, UserCheck, UserPlus } from "lucide-react";
import {
  GlassCard,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { ConfirmDialog, ModalDialog } from "@/components/ui/modal-dialog";
import { InlineFieldError, notify } from "@/components/ui/feedback";
import {
  CONFIGURABLE_FAMILY_PERMISSIONS,
  DEFAULT_FAMILY_PERMISSIONS,
} from "@/server/authorization/permissions";
import {
  fromCaughtError,
  isValidIndianMobile,
  isValidOptionalEmail,
  readApiResponse,
} from "@/lib/errors/client-errors";

export default function FamilyAccountsPage() {
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [perms, setPerms] = useState<Record<string, boolean>>({
    ...DEFAULT_FAMILY_PERMISSIONS,
  });
  const [createdInviteUrl, setCreatedInviteUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [inviteErrors, setInviteErrors] = useState<Record<string, string>>({});
  const [statusTarget, setStatusTarget] = useState<{
    id: string;
    fullName: string;
    nextStatus: "ACTIVE" | "REVOKED";
  } | null>(null);

  async function loadAccounts() {
    try {
      const res = await fetch("/api/admin/family");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Owner access required");
      setAccounts(json.accounts || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadAccounts();
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (fullName.trim().length < 2) errs.fullName = "Enter the family member's full name.";
    if (!email.trim() || !isValidOptionalEmail(email)) {
      errs.email = "Enter a valid email address.";
    }
    if (phone.trim() && !isValidIndianMobile(phone)) {
      errs.phone = "Enter a valid 10-digit Indian mobile number.";
    }
    if (Object.keys(errs).length > 0) {
      setInviteErrors(errs);
      return;
    }
    setInviteErrors({});

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/family", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim() || null,
          permissions: perms,
        }),
      });
      const parsed = await readApiResponse<{ inviteUrl?: string }>(
        res,
        "Unable to send family invitation."
      );
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success("Invitation created", `Invite link ready for ${fullName.trim()}.`);
      setCreatedInviteUrl(parsed.data.inviteUrl || null);
      if (!parsed.data.inviteUrl) setInviteOpen(false);
      setFullName("");
      setEmail("");
      setPhone("");
      await loadAccounts();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function togglePermission(userId: string, key: string, value: boolean) {
    const res = await fetch(`/api/admin/family/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permissions: { [key]: value } }),
    });
    const parsed = await readApiResponse(res, "Unable to update family permission.");
    if (parsed.ok) {
      notify.success("Permission updated");
      await loadAccounts();
    } else {
      notify.error(parsed.error.title, parsed.error.message);
    }
  }

  async function executeToggleStatus(userId: string, nextStatus: "ACTIVE" | "REVOKED") {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/family/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const parsed = await readApiResponse(res, "Unable to update account status.");
      if (parsed.ok) {
        notify.success(
          nextStatus === "REVOKED"
            ? "Access revoked & sessions terminated"
            : "Family access restored"
        );
        setStatusTarget(null);
        await loadAccounts();
      } else {
        notify.error(parsed.error.title, parsed.error.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <SkeletonBlock className="h-64" />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Role-Based Access Control"
        title="Family Accounts & Access Control"
        subtitle="Invite family members with dedicated accounts and server-enforced operational permissions (Owner only)."
        actions={
          !error && (
            <button
              type="button"
              onClick={() => {
                setCreatedInviteUrl(null);
                setInviteOpen(true);
              }}
              className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Invite Family Member
            </button>
          )
        }
      />

      {error ? (
        <GlassCard className="flex items-center gap-2 p-6 text-sm text-[var(--danger-ink)]">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          <span>{error}</span>
        </GlassCard>
      ) : (
        <div className="space-y-4">
          {accounts.map((acc) => (
            <GlassCard key={acc.id} className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--glass-border)] pb-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-ink)]">
                    <UserCheck className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold">{acc.fullName}</h2>
                      <StatusBadge
                        label={acc.role}
                        variant={acc.role === "OWNER" ? "purple" : "info"}
                      />
                      <StatusBadge
                        label={acc.status}
                        variant={statusToVariant(acc.status)}
                      />
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {acc.email} {acc.phone ? `· ${acc.phone}` : ""} · MFA:{" "}
                      {acc.mfaEnabled ? "Enabled" : "Off"}
                    </p>
                  </div>
                </div>
                {acc.role !== "OWNER" && (
                  <button
                    type="button"
                    onClick={() =>
                      setStatusTarget({
                        id: acc.id,
                        fullName: acc.fullName,
                        nextStatus: acc.status === "REVOKED" ? "ACTIVE" : "REVOKED",
                      })
                    }
                    className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
                      acc.status === "REVOKED"
                        ? "bg-[#08704F] text-white"
                        : "border border-[#B81D1D]/30 text-[var(--danger-ink)] hover:bg-[#B81D1D]/10"
                    }`}
                  >
                    {acc.status === "REVOKED" ? "Restore Access" : "Revoke Access"}
                  </button>
                )}
              </div>

              {acc.role === "FAMILY" && (
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {CONFIGURABLE_FAMILY_PERMISSIONS.map((perm) => (
                    <label
                      key={perm.key}
                      className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(acc.permissions[perm.key])}
                        onChange={(e) =>
                          togglePermission(acc.id, perm.key, e.target.checked)
                        }
                        className="mt-0.5 h-4 w-4"
                      />
                      <div>
                        <p className="font-semibold">{perm.label}</p>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          {perm.description}
                        </p>
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </GlassCard>
          ))}
        </div>
      )}

      <ModalDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Family Member"
        subtitle="Creates an invite-only family account with configurable permissions"
        maxWidthClass="w-full max-w-2xl"
      >
        {createdInviteUrl ? (
          <div className="space-y-4">
            <p className="text-sm font-medium text-[var(--success-ink)]">
              Invitation created! Share this one-time activation link securely with your family member:
            </p>
            <div className="flex items-center gap-2 break-all rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-xs">
              <span className="flex-1">{createdInviteUrl}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(createdInviteUrl);
                  notify.success("Invite link copied");
                }}
                className="glass-button-primary inline-flex shrink-0 items-center gap-1 px-3 py-1.5 text-xs"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="glass-button-primary px-4 py-2 text-xs font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form noValidate onSubmit={handleInvite} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Full Name *</label>
                <input
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (inviteErrors.fullName)
                      setInviteErrors((p) => ({ ...p, fullName: "" }));
                  }}
                  className={`glass-input h-10 w-full px-3 text-sm ${
                    inviteErrors.fullName ? "!border-[#B81D1D]" : ""
                  }`}
                />
                <InlineFieldError message={inviteErrors.fullName} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Email Address *</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (inviteErrors.email)
                      setInviteErrors((p) => ({ ...p, email: "" }));
                  }}
                  className={`glass-input h-10 w-full px-3 text-sm ${
                    inviteErrors.email ? "!border-[#B81D1D]" : ""
                  }`}
                />
                <InlineFieldError message={inviteErrors.email} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Phone (optional)</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (inviteErrors.phone)
                      setInviteErrors((p) => ({ ...p, phone: "" }));
                  }}
                  className={`glass-input h-10 w-full px-3 text-sm ${
                    inviteErrors.phone ? "!border-[#B81D1D]" : ""
                  }`}
                />
                <InlineFieldError message={inviteErrors.phone} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {CONFIGURABLE_FAMILY_PERMISSIONS.map((perm) => (
                <label
                  key={perm.key}
                  className="flex items-start gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-2.5 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(perms[perm.key])}
                    onChange={(e) =>
                      setPerms((p) => ({ ...p, [perm.key]: e.target.checked }))
                    }
                    className="mt-0.5"
                  />
                  <span>{perm.label}</span>
                </label>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="glass-button-secondary px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="glass-button-primary px-4 py-2 text-sm font-semibold"
              >
                {submitting ? "Sending Invite..." : "Create Invitation"}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        onConfirm={() => {
          if (statusTarget)
            void executeToggleStatus(statusTarget.id, statusTarget.nextStatus);
        }}
        loading={submitting}
        title={
          statusTarget?.nextStatus === "REVOKED"
            ? `Revoke Access for ${statusTarget.fullName}`
            : `Restore Access for ${statusTarget?.fullName ?? ""}`
        }
        message={
          statusTarget?.nextStatus === "REVOKED"
            ? "Immediately terminate all active sessions and block this family member from signing in?"
            : "Allow this family member to sign back in with their configured permissions?"
        }
        consequences={
          statusTarget?.nextStatus === "REVOKED"
            ? [
                "Existing financial and audit records logged by this member remain preserved.",
                "Access can be restored later by the property owner.",
              ]
            : undefined
        }
        confirmLabel={
          statusTarget?.nextStatus === "REVOKED" ? "Revoke Access" : "Restore Access"
        }
        destructive={statusTarget?.nextStatus === "REVOKED"}
      />
    </div>
  );
}
