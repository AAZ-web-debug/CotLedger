"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, ExternalLink, MessageSquare } from "lucide-react";
import {
  EmptyState,
  GlassCard,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { InlineFieldError, notify } from "@/components/ui/feedback";
import { fromCaughtError, readApiResponse } from "@/lib/errors/client-errors";

function RemindersInner() {
  const params = useSearchParams();
  const initialTenancyId = params.get("tenancyId") || params.get("tenancy") || "";

  const [data, setData] = useState<{ reminders: any[]; suggestions: any[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTenancyId, setSelectedTenancyId] = useState(initialTenancyId);
  const [reminderType, setReminderType] = useState("OVERDUE_RENT");
  const [messageText, setMessageText] = useState("");
  const [messageError, setMessageError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function loadAll() {
    try {
      const res = await fetch("/api/reminders", { cache: "no-store" });
      const parsed = await readApiResponse<{ reminders: any[]; suggestions: any[] }>(
        res,
        "Unable to load reminder suggestions."
      );
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      setData(parsed.data);
      const list = parsed.data.suggestions || [];
      const chosen =
        list.find((s: any) => s.tenancyId === (selectedTenancyId || initialTenancyId)) ||
        list[0];
      if (chosen) {
        setSelectedTenancyId(chosen.tenancyId);
        setReminderType(chosen.reminderType);
        setMessageText(chosen.defaultMessage);
      }
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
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
    if (messageText.trim().length < 5) {
      setMessageError("Enter the reminder message before opening WhatsApp.");
      return;
    }
    setMessageError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenancyId: selectedTenancyId,
          reminderType,
          messageText: messageText.trim(),
          markOpened: true,
        }),
      });
      const parsed = await readApiResponse<{ reminder: { whatsappUrl: string } }>(
        res,
        "Unable to prepare WhatsApp reminder."
      );
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success("Reminder logged", "Opening WhatsApp click-to-chat draft.");
      window.open(parsed.data.reminder.whatsappUrl, "_blank", "noopener");
      await loadAll();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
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
    const parsed = await readApiResponse(res);
    if (parsed.ok) {
      notify.success("Marked manually confirmed sent");
      await loadAll();
    } else {
      notify.error(parsed.error.title, parsed.error.message);
    }
  }

  if (loading || !data) return <SkeletonBlock className="h-64" />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Tenant Communication"
        title="WhatsApp Reminders"
        subtitle="Preview tenant-specific reminders and open WhatsApp click-to-chat manually. Only the selected tenant's own dues are included."
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <GlassCard>
          <SectionHeader
            title="Compose & Preview Reminder"
            subtitle="Prefills WhatsApp Web / app for manual confirmation"
          />
          <div className="mt-4">
            {data.suggestions.length === 0 ? (
              <EmptyState
                icon={<MessageSquare className="h-6 w-6" aria-hidden="true" />}
                title="No active tenants for reminders"
                description="Once residents are onboarded, personalized rent, electricity, or document reminders can be previewed and opened in WhatsApp here."
              />
            ) : (
              <form noValidate onSubmit={handleOpenWhatsApp} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Tenant</label>
                    <select
                      value={selectedTenancyId}
                      onChange={(e) => onSelectTenant(e.target.value)}
                      className="glass-input h-10 w-full px-3 text-sm"
                    >
                      {data.suggestions.map((s) => (
                        <option key={s.tenancyId} value={s.tenancyId}>
                          {s.tenantName} ({s.bedCode})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Reminder Type</label>
                    <select
                      value={reminderType}
                      onChange={(e) => setReminderType(e.target.value)}
                      className="glass-input h-10 w-full px-3 text-sm"
                    >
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
                  <label className="mb-1 block text-xs font-medium">Editable Message Preview *</label>
                  <textarea
                    rows={8}
                    value={messageText}
                    onChange={(e) => {
                      setMessageText(e.target.value);
                      if (messageError) setMessageError("");
                    }}
                    className={`glass-input w-full p-3 text-sm ${
                      messageError ? "!border-[#B81D1D]" : ""
                    }`}
                  />
                  <InlineFieldError message={messageError} />
                </div>

                <p className="rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-[11px] text-[var(--text-secondary)]">
                  Opening WhatsApp prepares the message draft for manual send — automated delivery is not claimed without a WhatsApp Business API webhook.
                </p>

                <button
                  type="submit"
                  disabled={submitting}
                  className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  {submitting ? "Opening..." : "Open in WhatsApp"}
                </button>
              </form>
            )}
          </div>
        </GlassCard>

        <GlassCard>
          <SectionHeader title="Reminder Activity History" subtitle="Opened vs manually confirmed sent" />
          <div className="mt-4">
            {data.reminders.length === 0 ? (
              <EmptyState
                icon={<MessageSquare className="h-6 w-6" aria-hidden="true" />}
                title="No reminders logged yet"
                description="Every reminder opened via WhatsApp is logged here so family members avoid sending duplicate reminders."
              />
            ) : (
              <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
                {data.reminders.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        {r.tenantName} ({r.bedCode})
                      </span>
                      <StatusBadge
                        label={r.status.replace(/_/g, " ")}
                        variant={statusToVariant(
                          r.status === "MANUALLY_CONFIRMED_SENT" ? "PAID" : "UPCOMING"
                        )}
                      />
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      {r.reminderType.replace(/_/g, " ")} · +{r.recipientPhone}
                    </p>
                    {r.status !== "MANUALLY_CONFIRMED_SENT" && (
                      <button
                        type="button"
                        onClick={() => confirmSent(r.id)}
                        className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[var(--success-ink)] hover:underline"
                      >
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Confirm Sent Manually
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}

export default function RemindersPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-[var(--text-secondary)]">
          Loading reminders...
        </div>
      }
    >
      <RemindersInner />
    </Suspense>
  );
}
