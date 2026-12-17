"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, ExternalLink, MessageSquare } from "lucide-react";
import {
  Card,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { toast } from "sonner";

function RemindersInner() {
  const params = useSearchParams();
  const initialTenancyId = params.get("tenancyId") || "";

  const [data, setData] = useState<{ reminders: any[]; suggestions: any[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTenancyId, setSelectedTenancyId] = useState(initialTenancyId);
  const [reminderType, setReminderType] = useState("OVERDUE_RENT");
  const [messageText, setMessageText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function loadAll() {
    try {
      const res = await fetch("/api/reminders");
      const json = await res.json();
      setData(json);
      const list = json.suggestions || [];
      const chosen = list.find((s: any) => s.tenancyId === (selectedTenancyId || initialTenancyId)) || list[0];
      if (chosen) {
        setSelectedTenancyId(chosen.tenancyId);
        setReminderType(chosen.reminderType);
        setMessageText(chosen.defaultMessage);
      }
    } catch {
      toast.error("Failed to load reminders");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadAll();
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSelectTenant(tid: string) {
    setSelectedTenancyId(tid);
    const s = data?.suggestions.find((x) => x.tenancyId === tid);
    if (s) {
      setReminderType(s.reminderType);
      setMessageText(s.defaultMessage);
    }
  }

  async function handleOpenWhatsApp(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTenancyId) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenancyId: selectedTenancyId,
          reminderType,
          messageText,
          markOpened: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success("Reminder logged — opening WhatsApp click-to-chat");
      window.open(json.reminder.whatsappUrl, "_blank", "noopener");
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmSent(id: string) {
    const res = await fetch("/api/reminders", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "MANUALLY_CONFIRMED_SENT" }),
    });
    if (res.ok) {
      toast.success("Marked manually confirmed sent");
      loadAll();
    }
  }

  if (loading || !data) return <SkeletonBlock className="h-64" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp Reminders"
        subtitle="Preview and edit tenant-specific payment reminders, then open WhatsApp click-to-chat manually (never exposes other tenants' details)"
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 text-base font-semibold">Compose &amp; Preview Reminder</h2>
          {data.suggestions.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No tenants available.</p>
          ) : (
            <form onSubmit={handleOpenWhatsApp} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Tenant</label>
                  <select value={selectedTenancyId} onChange={(e) => onSelectTenant(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
                    {data.suggestions.map((s) => (
                      <option key={s.tenancyId} value={s.tenancyId}>
                        {s.tenantName} ({s.bedCode})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Reminder Type</label>
                  <select value={reminderType} onChange={(e) => setReminderType(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
                    <option value="UPCOMING_RENT">Upcoming Rent</option>
                    <option value="RENT_DUE_TODAY">Rent Due Today</option>
                    <option value="OVERDUE_RENT">Overdue Rent</option>
                    <option value="PENDING_ELECTRICITY">Pending Electricity</option>
                    <option value="PENDING_DEPOSIT">Pending Deposit</option>
                    <option value="MISSING_DOCUMENTS">Missing Documents</option>
                    <option value="POST_CHECKOUT_BALANCE">Post-Checkout Balance</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">Editable Message Preview</label>
                <textarea rows={9} required value={messageText} onChange={(e) => setMessageText(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-sm" />
              </div>

              <p className="text-[11px] text-[var(--text-secondary)]">
                Note: This opens WhatsApp with a prefilled message for you to send manually. No automated delivery is claimed without a WhatsApp Business API integration.
              </p>

              <button type="submit" disabled={submitting} className="btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold">
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                {submitting ? "Opening..." : "Open in WhatsApp"}
              </button>
            </form>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <h2 className="text-base font-semibold">Reminder Activity History</h2>
          </div>
          {data.reminders.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No reminders generated yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {data.reminders.map((r) => (
                <div key={r.id} className="rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{r.tenantName} ({r.bedCode})</span>
                    <StatusBadge label={r.status.replace(/_/g, " ")} variant={statusToVariant(r.status === "MANUALLY_CONFIRMED_SENT" ? "PAID" : "UPCOMING")} />
                  </div>
                  <p className="mt-1 text-[var(--text-secondary)]">{r.reminderType.replace(/_/g, " ")} • +{r.recipientPhone}</p>
                  {r.status !== "MANUALLY_CONFIRMED_SENT" && (
                    <button type="button" onClick={() => confirmSent(r.id)} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-600 hover:underline">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Confirm Sent Manually
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default function RemindersPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[var(--text-secondary)]">Loading reminders...</div>}>
      <RemindersInner />
    </Suspense>
  );
}
