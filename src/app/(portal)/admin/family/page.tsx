"use client";

import React, { useEffect, useState } from "react";
import { Copy, ShieldAlert, UserCheck, UserPlus } from "lucide-react";
import {
  Card,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/modal-dialog";
import {
  CONFIGURABLE_FAMILY_PERMISSIONS,
  DEFAULT_FAMILY_PERMISSIONS,
} from "@/server/authorization/permissions";
import { toast } from "sonner";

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
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/family", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          email,
          phone: phone || null,
          permissions: perms,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success(`Invitation created for ${fullName}`);
      setCreatedInviteUrl(json.inviteUrl || null);
      if (!json.inviteUrl) setInviteOpen(false);
      setFullName("");
      setEmail("");
      setPhone("");
      loadAccounts();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invite failed");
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
    if (res.ok) {
      toast.success("Permission updated");
      loadAccounts();
    } else {
      toast.error("Failed to update permission");
    }
  }

  async function toggleStatus(userId: string, nextStatus: "ACTIVE" | "REVOKED") {
    const res = await fetch(`/api/admin/family/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      toast.success(nextStatus === "REVOKED" ? "Access revoked & sessions terminated" : "Access restored");
      loadAccounts();
    } else {
      toast.error("Failed to update status");
    }
  }

  if (loading) return <SkeletonBlock className="h-64" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Family Accounts & Access Control"
        subtitle="Invite family members with individual accounts and server-enforced permissions (Owner only)"
        actions={
          !error && (
            <button
              type="button"
              onClick={() => {
                setCreatedInviteUrl(null);
                setInviteOpen(true);
              }}
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Invite Family Member
            </button>
          )
        }
      />

      {error ? (
        <Card className="p-6 flex items-center gap-2 text-sm text-red-600">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          <span>{error}</span>
        </Card>
      ) : (
        <div className="space-y-4">
          {accounts.map((acc) => (
            <Card key={acc.id} className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
                <div className="flex items-center gap-3">
                  <UserCheck className="h-5 w-5 text-blue-600" aria-hidden="true" />
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold">{acc.fullName}</h2>
                      <StatusBadge label={acc.role} variant={acc.role === "OWNER" ? "purple" : "info"} />
                      <StatusBadge label={acc.status} variant={statusToVariant(acc.status)} />
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {acc.email} {acc.phone ? `• ${acc.phone}` : ""} • MFA: {acc.mfaEnabled ? "Enabled" : "Off"}
                    </p>
                  </div>
                </div>
                {acc.role !== "OWNER" && (
                  <button
                    type="button"
                    onClick={() => toggleStatus(acc.id, acc.status === "REVOKED" ? "ACTIVE" : "REVOKED")}
                    className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
                      acc.status === "REVOKED"
                        ? "bg-emerald-600 text-white"
                        : "border border-red-500/30 text-red-600"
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
                      className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-3 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(acc.permissions[perm.key])}
                        onChange={(e) => togglePermission(acc.id, perm.key, e.target.checked)}
                        className="mt-0.5 h-4 w-4"
                      />
                      <div>
                        <p className="font-semibold">{perm.label}</p>
                        <p className="text-[11px] text-[var(--text-secondary)]">{perm.description}</p>
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </Card>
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
            <p className="text-sm font-medium text-emerald-600">
              Invitation created! Share this one-time activation link securely with your family member:
            </p>
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs break-all">
              <span className="flex-1">{createdInviteUrl}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(createdInviteUrl);
                  toast.success("Copied invite link");
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-white shrink-0"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy
              </button>
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => setInviteOpen(false)} className="btn-primary px-4 py-2 text-xs font-semibold">Done</button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleInvite} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Full Name *</label>
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Email Address *</label>
                <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Phone (optional)</label>
                <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {CONFIGURABLE_FAMILY_PERMISSIONS.map((perm) => (
                <label key={perm.key} className="flex items-start gap-2 rounded-xl border border-[var(--border-subtle)] p-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={Boolean(perms[perm.key])}
                    onChange={(e) => setPerms((p) => ({ ...p, [perm.key]: e.target.checked }))}
                    className="mt-0.5"
                  />
                  <span>{perm.label}</span>
                </label>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setInviteOpen(false)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancel</button>
              <button type="submit" disabled={submitting} className="btn-primary px-4 py-2 text-sm font-semibold">
                {submitting ? "Sending Invite..." : "Create Invitation"}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
