"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Download,
  FileCheck,
  Plus,
} from "lucide-react";
import {
  EmptyState,
  GlassCard,
  GlassTabs,
  MetricCard,
  MoneyText,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import {
  ConfirmDialog,
  ModalDialog,
  ReasonPromptDialog,
} from "@/components/ui/modal-dialog";
import { InlineFieldError, notify } from "@/components/ui/feedback";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { formatINR, rupeesToPaise } from "@/lib/money/paise";
import { fromCaughtError, readApiResponse } from "@/lib/errors/client-errors";
import { useUnsavedChangesWarning } from "@/lib/hooks/use-unsaved-changes";

function CheckoutInner() {
  const params = useSearchParams();
  const initialTenancyId = params.get("tenancyId") || params.get("tenancy") || "";

  const [tab, setTab] = useState<"settlements" | "notices">("settlements");
  const [activeTenancies, setActiveTenancies] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [notices, setNotices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Notice modal
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [noticeTenancyId, setNoticeTenancyId] = useState(initialTenancyId);
  const [noticeSubDate, setNoticeSubDate] = useState(todayIST());
  const [noticeExpDate, setNoticeExpDate] = useState(todayIST());
  const [noticeNotes, setNoticeNotes] = useState("");

  // Checkout wizard modal
  const [checkoutOpen, setCheckoutOpen] = useState(Boolean(initialTenancyId));
  const [coTenancyId, setCoTenancyId] = useState(initialTenancyId);
  const [actualVacatingDate, setActualVacatingDate] = useState(todayIST());
  const [lastChargeableDate, setLastChargeableDate] = useState(todayIST());
  const [provisionalElecRupees, setProvisionalElecRupees] = useState("0");
  const [damageLabel, setDamageLabel] = useState("");
  const [damageRupees, setDamageRupees] = useState("");
  const [earlyApproved, setEarlyApproved] = useState(false);
  const [earlyReason, setEarlyReason] = useState("");
  const [waiveNotice, setWaiveNotice] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [preview, setPreview] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);

  // Refund payment modal
  const [refundTarget, setRefundTarget] = useState<any>(null);
  const [refundDate, setRefundDate] = useState(todayIST());
  const [refundMethod, setRefundMethod] = useState<
    "UPI" | "BANK_TRANSFER" | "CASH" | "OTHER"
  >("UPI");
  const [refundRef, setRefundRef] = useState("");
  const [noticeErrors, setNoticeErrors] = useState<Record<string, string>>({});
  const [refundErrors, setRefundErrors] = useState<Record<string, string>>({});
  const [withdrawNoticeId, setWithdrawNoticeId] = useState<string | null>(null);
  const [confirmCheckoutMode, setConfirmCheckoutMode] = useState<{
    finalizeNow: boolean;
  } | null>(null);
  const [confirmRefundOpen, setConfirmRefundOpen] = useState(false);

  useUnsavedChangesWarning(checkoutOpen && Boolean(preview));

  async function loadAll() {
    try {
      const [bRes, sRes, nRes] = await Promise.all([
        fetch("/api/billing", { cache: "no-store" }),
        fetch("/api/settlements", { cache: "no-store" }),
        fetch("/api/notices", { cache: "no-store" }),
      ]);
      const [bParsed, sParsed, nParsed] = await Promise.all([
        readApiResponse<{ activeTenancies: any[] }>(bRes, "Unable to load tenancies."),
        readApiResponse<{ settlements: any[] }>(sRes, "Unable to load settlements."),
        readApiResponse<{ notices: any[] }>(nRes, "Unable to load notices."),
      ]);
      if (!bParsed.ok || !sParsed.ok || !nParsed.ok) {
        notify.error("Could not load checkout & notice records");
        return;
      }
      const tenancies = bParsed.data.activeTenancies || [];
      setActiveTenancies(tenancies);
      setSettlements(sParsed.data.settlements || []);
      setNotices(nParsed.data.notices || []);
      if (!coTenancyId && tenancies[0]) setCoTenancyId(tenancies[0].tenancyId);
      if (!noticeTenancyId && tenancies[0]) setNoticeTenancyId(tenancies[0].tenancyId);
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

  async function handleSubmitNotice(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!noticeTenancyId) errs.noticeTenancyId = "Select an active resident.";
    if (!noticeSubDate) errs.noticeSubDate = "Select the notice submission date.";
    if (!noticeExpDate) errs.noticeExpDate = "Select the expected vacating date.";
    if (noticeSubDate && noticeExpDate && noticeExpDate < noticeSubDate) {
      errs.noticeExpDate = "Expected vacating date cannot precede notice submission date.";
    }
    if (Object.keys(errs).length > 0) {
      setNoticeErrors(errs);
      return;
    }
    setNoticeErrors({});

    setSubmitting(true);
    try {
      const res = await fetch("/api/notices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenancyId: noticeTenancyId,
          submissionDate: noticeSubDate,
          expectedVacatingDate: noticeExpDate,
          notes: noticeNotes || null,
        }),
      });
      const parsed = await readApiResponse(res, "Unable to record vacating notice.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        "Vacating notice recorded",
        "Bed remains occupied until physical checkout is completed."
      );
      setNoticeOpen(false);
      await loadAll();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function executeWithdrawNotice(id: string, reason: string) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/notices/${id}/withdraw`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const parsed = await readApiResponse(res, "Unable to withdraw notice.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success("Notice withdrawn", "Resident restored to active status.");
      setWithdrawNoticeId(null);
      await loadAll();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePreviewSettlement() {
    if (!coTenancyId) return;
    try {
      const dmgPaise = damageRupees ? rupeesToPaise(damageRupees) : 0;
      const res = await fetch("/api/settlements/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenancyId: coTenancyId,
          actualVacatingDate,
          lastChargeableDate,
          provisionalElectricityPaise: rupeesToPaise(provisionalElecRupees || "0"),
          otherDeductionsPaise: dmgPaise,
          waiveNoticeFullCycleRule: waiveNotice,
        }),
      });
      const parsed = await readApiResponse(res, "Unable to compute settlement preview.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      setPreview(parsed.data);
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    }
  }

  async function handleFinalizeCheckout(finalizeNow: boolean) {
    setSubmitting(true);
    try {
      const otherDeductions =
        damageLabel && damageRupees && Number(damageRupees) > 0
          ? [
              {
                label: damageLabel,
                amountPaise: rupeesToPaise(damageRupees),
                itemType: "DAMAGE_DEDUCTION" as const,
              },
            ]
          : [];

      const res = await fetch("/api/settlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenancyId: coTenancyId,
          actualVacatingDate,
          lastChargeableDate,
          provisionalElectricityPaise: rupeesToPaise(provisionalElecRupees || "0"),
          otherDeductions,
          earlyCheckoutApproved: earlyApproved,
          earlyCheckoutReason: earlyReason || null,
          waiveNoticeFullCycleRule: waiveNotice,
          overrideReason: overrideReason || null,
          submitForApproval: !finalizeNow,
          finalizeNow,
        }),
      });
      const parsed = await readApiResponse(res, "Checkout settlement could not be processed.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        finalizeNow ? "Physical checkout completed" : "Settlement submitted for owner approval",
        finalizeNow
          ? "Cot released to vacant and final settlement statement generated."
          : "Pending owner review before releasing cot."
      );
      setConfirmCheckoutMode(null);
      setCheckoutOpen(false);
      setPreview(null);
      await loadAll();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleRequestRefundSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!refundTarget) return;
    if (!refundDate) {
      setRefundErrors({ refundDate: "Select the actual refund payment date." });
      return;
    }
    setRefundErrors({});
    setConfirmRefundOpen(true);
  }

  async function executeRecordRefund() {
    if (!refundTarget) return;
    setSubmitting(true);
    try {
      const remaining = refundTarget.settlementBalancePaise - refundTarget.actualRefundPaidPaise;
      const res = await fetch(`/api/settlements/${refundTarget.id}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountPaise: remaining,
          refundDate,
          paymentMethod: refundMethod,
          transactionRef: refundRef || null,
        }),
      });
      const parsed = await readApiResponse(res, "Unable to record refund payment.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        "Refund payment recorded",
        "Deposit refund liability settled and audit trail saved."
      );
      setConfirmRefundOpen(false);
      setRefundTarget(null);
      await loadAll();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-14 w-72" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  const calc = preview?.calculation;
  const activeNoticeCount = notices.filter(
    (n) => n.status !== "COMPLETED" && n.status !== "WITHDRAWN"
  ).length;
  const pendingRefundCount = settlements.filter((s) => s.status === "REFUND_PENDING").length;
  const settledCount = settlements.filter((s) => s.status === "SETTLED").length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Tenancy Exit Workspace"
        title="Notice & Checkout Settlements"
        subtitle="1-month notice (+7d tolerance), 6-month lock-in checks, ₹250 checkout cleaning, invoice settlement breakdown, and separate refund execution."
        actions={
          <>
            <button
              type="button"
              onClick={() => setNoticeOpen(true)}
              disabled={activeTenancies.length === 0}
              className="glass-button-secondary inline-flex h-10 items-center gap-1.5 px-3.5 text-xs font-medium disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Record Notice
            </button>
            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              disabled={activeTenancies.length === 0}
              className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold disabled:opacity-40"
            >
              <FileCheck className="h-4 w-4" aria-hidden="true" />
              Start Checkout Settlement
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <MetricCard
          label="Active Vacating Notices"
          value={activeNoticeCount}
          tone="warning"
          subtext="Serving 1-month / 7d tolerance window"
        />
        <MetricCard
          label="Pending Refund Payouts"
          value={pendingRefundCount}
          tone={pendingRefundCount > 0 ? "brand" : "neutral"}
          subtext="Approved settlements awaiting refund"
        />
        <MetricCard
          label="Completed Settlements"
          value={settledCount}
          tone="success"
          subtext="Closed tenancies with final statements"
        />
      </div>

      <GlassTabs
        ariaLabel="Exit workflow views"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "settlements", label: "Final Settlements", count: settlements.length },
          { id: "notices", label: "Vacating Notices", count: notices.length },
        ]}
      />

      {tab === "settlements" && (
        <div className="space-y-4">
          {settlements.length === 0 ? (
            <EmptyState
              icon={<ArrowRightLeft className="h-6 w-6" aria-hidden="true" />}
              title="No checkout settlements recorded yet"
              description="When a resident serves notice or moves out, run the guided Checkout Settlement engine to compute prorated vs full-cycle rent, electricity, ₹250 cleaning, and deposit refund."
            />
          ) : (
            settlements.map((s) => (
              <GlassCard key={s.id} className="p-5 space-y-4">
                <div className="flex flex-col gap-3 border-b border-[var(--glass-border)] pb-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold">
                        {s.tenantName} ({s.bedCode})
                      </h2>
                      <StatusBadge
                        label={s.status.replace(/_/g, " ")}
                        variant={statusToVariant(s.status)}
                      />
                      <StatusBadge
                        label={s.noticeCompliance.replace(/_/g, " ")}
                        variant={statusToVariant(s.noticeCompliance)}
                      />
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      Vacated: {formatIndianDate(s.actualVacatingDate)} · Final cycle days:{" "}
                      {s.chargeableDays}/{s.totalCycleDays} · Lock-in:{" "}
                      {s.lockInCompliant ? "Completed" : "Early Checkout"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {s.status === "REFUND_PENDING" && (
                      <button
                        type="button"
                        onClick={() => setRefundTarget(s)}
                        className="glass-button-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Record Refund Paid
                      </button>
                    )}
                    {s.receiptId && (
                      <a
                        href={`/api/receipts/${s.receiptId}/pdf`}
                        target="_blank"
                        rel="noreferrer"
                        className="glass-button-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Statement PDF
                      </a>
                    )}
                  </div>
                </div>

                {/* Invoice Breakdown Strip */}
                <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-4 text-xs sm:grid-cols-5">
                  <div>
                    <p className="text-[var(--text-secondary)]">Deposit Held</p>
                    <p className="mt-1 font-semibold tabular-nums">
                      <MoneyText paise={s.availableDepositPaise} />
                    </p>
                  </div>
                  <div>
                    <p className="text-[var(--text-secondary)]">Final Cycle Rent</p>
                    <p className="mt-1 font-semibold tabular-nums">
                      <MoneyText paise={s.overriddenFinalRentPaise ?? s.calculatedFinalRentPaise} />
                    </p>
                  </div>
                  <div>
                    <p className="text-[var(--text-secondary)]">Electricity &amp; Arrears</p>
                    <p className="mt-1 font-semibold tabular-nums">
                      <MoneyText
                        paise={
                          s.previousRentArrearsPaise +
                          s.pendingElectricityPaise +
                          s.provisionalElectricityPaise
                        }
                      />
                    </p>
                  </div>
                  <div>
                    <p className="text-[var(--text-secondary)]">Cleaning &amp; Other</p>
                    <p className="mt-1 font-semibold tabular-nums">
                      <MoneyText
                        paise={
                          (s.overriddenCleaningPaise ?? s.cleaningChargePaise) +
                          s.otherDeductionsPaise
                        }
                      />
                    </p>
                  </div>
                  <div>
                    <p className="text-[var(--text-secondary)]">
                      {s.settlementBalancePaise >= 0 ? "Refund Payable" : "Recoverable"}
                    </p>
                    <p
                      className={`mt-1 text-sm font-bold tabular-nums ${
                        s.settlementBalancePaise >= 0
                          ? "text-[var(--success-ink)]"
                          : "text-[var(--danger-ink)]"
                      }`}
                    >
                      <MoneyText paise={Math.abs(s.settlementBalancePaise)} />
                    </p>
                  </div>
                </div>
              </GlassCard>
            ))
          )}
        </div>
      )}

      {tab === "notices" && (
        notices.length === 0 ? (
          <EmptyState
            icon={<FileCheck className="h-6 w-6" aria-hidden="true" />}
            title="No vacating notices submitted"
            description="Record a vacating notice to calculate the 1-calendar-month compliant date and 7-day tolerance date."
          />
        ) : (
          <div className="glass-table-wrap overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-xs text-[var(--text-secondary)]">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">Tenant</th>
                    <th scope="col" className="px-4 py-3 font-medium">Submitted</th>
                    <th scope="col" className="px-4 py-3 font-medium">Expected Vacating</th>
                    <th scope="col" className="px-4 py-3 font-medium">Compliant / Tolerated</th>
                    <th scope="col" className="px-4 py-3 font-medium">Status</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]">
                  {notices.map((n) => (
                    <tr key={n.id} className="hover:bg-[var(--bg-elevated)]/40">
                      <td className="px-4 py-3 font-semibold">
                        {n.tenantName} ({n.bedCode})
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        {formatIndianDate(n.submissionDate)}
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        {formatIndianDate(n.expectedVacatingDate)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatIndianDate(n.fullyCompliantDate)} (tol:{" "}
                        {formatIndianDate(n.earliestToleratedDate)})
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          label={n.status.replace(/_/g, " ")}
                          variant={statusToVariant(n.status)}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {n.status !== "COMPLETED" && n.status !== "WITHDRAWN" && (
                          <button
                            type="button"
                            onClick={() => setWithdrawNoticeId(n.id)}
                            className="text-xs font-medium text-[var(--danger-ink)] hover:underline"
                          >
                            Withdraw
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* Notice Modal */}
      <ModalDialog
        open={noticeOpen}
        onClose={() => setNoticeOpen(false)}
        title="Submit Vacating Notice"
      >
        <form noValidate onSubmit={handleSubmitNotice} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Tenant *</label>
            <select
              value={noticeTenancyId}
              onChange={(e) => {
                setNoticeTenancyId(e.target.value);
                if (noticeErrors.noticeTenancyId)
                  setNoticeErrors((p) => ({ ...p, noticeTenancyId: "" }));
              }}
              className={`glass-input h-10 w-full px-3 text-sm ${
                noticeErrors.noticeTenancyId ? "!border-[#B81D1D]" : ""
              }`}
            >
              {activeTenancies.map((t) => (
                <option key={t.tenancyId} value={t.tenancyId}>
                  {t.tenantName} ({t.bedCode})
                </option>
              ))}
            </select>
            <InlineFieldError message={noticeErrors.noticeTenancyId} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Notice Submission Date *</label>
              <input
                type="date"
                value={noticeSubDate}
                onChange={(e) => setNoticeSubDate(e.target.value)}
                className={`glass-input h-10 w-full px-3 text-sm ${
                  noticeErrors.noticeSubDate ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={noticeErrors.noticeSubDate} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Expected Vacating Date *</label>
              <input
                type="date"
                value={noticeExpDate}
                onChange={(e) => {
                  setNoticeExpDate(e.target.value);
                  if (noticeErrors.noticeExpDate)
                    setNoticeErrors((p) => ({ ...p, noticeExpDate: "" }));
                }}
                className={`glass-input h-10 w-full px-3 text-sm ${
                  noticeErrors.noticeExpDate ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={noticeErrors.noticeExpDate} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Notes</label>
            <input
              value={noticeNotes}
              onChange={(e) => setNoticeNotes(e.target.value)}
              className="glass-input h-10 w-full px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setNoticeOpen(false)}
              className="glass-button-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="glass-button-primary px-4 py-2 text-sm font-semibold"
            >
              Save Notice
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Checkout Wizard Modal */}
      <ModalDialog
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title="Checkout & Final Settlement Engine"
        subtitle="Calculates prorated vs full-month rent, electricity, ₹250 cleaning, credits, and deposit settlement"
        maxWidthClass="w-full max-w-2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Select Tenant *</label>
              <select
                value={coTenancyId}
                onChange={(e) => {
                  setCoTenancyId(e.target.value);
                  setPreview(null);
                }}
                className="glass-input h-10 w-full px-3 text-sm"
              >
                {activeTenancies.map((t) => (
                  <option key={t.tenancyId} value={t.tenancyId}>
                    {t.tenantName} ({t.bedCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Actual Vacating Date *</label>
              <input
                type="date"
                value={actualVacatingDate}
                onChange={(e) => {
                  setActualVacatingDate(e.target.value);
                  setLastChargeableDate(e.target.value);
                }}
                className="glass-input h-10 w-full px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">
                Last Chargeable Occupancy Day *
              </label>
              <input
                type="date"
                value={lastChargeableDate}
                onChange={(e) => setLastChargeableDate(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">
                Provisional Electricity (₹, if final bill pending)
              </label>
              <input
                inputMode="decimal"
                value={provisionalElecRupees}
                onChange={(e) => setProvisionalElecRupees(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Damage / Other Label</label>
                <input
                  value={damageLabel}
                  onChange={(e) => setDamageLabel(e.target.value)}
                  placeholder="e.g. Key replacement"
                  className="glass-input h-10 w-full px-2.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Amount (₹)</label>
                <input
                  inputMode="decimal"
                  value={damageRupees}
                  onChange={(e) => setDamageRupees(e.target.value)}
                  placeholder="0"
                  className="glass-input h-10 w-full px-2.5 text-xs tabular-nums"
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handlePreviewSettlement}
            className="glass-button-secondary px-4 py-2 text-xs font-semibold"
          >
            Calculate Settlement Preview
          </button>

          {calc && (
            <div className="space-y-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-4 text-xs">
              {!calc.lockInCompliant && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">
                      Early Checkout Warning: 6-month minimum stay completes on{" "}
                      {formatIndianDate(calc.minimumStayCompletionDate)}.
                    </p>
                    <label className="mt-2 flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={earlyApproved}
                        onChange={(e) => setEarlyApproved(e.target.checked)}
                      />
                      <span>Owner approves early checkout exception</span>
                    </label>
                    {earlyApproved && (
                      <input
                        placeholder="Owner approval reason (required)"
                        value={earlyReason}
                        onChange={(e) => setEarlyReason(e.target.value)}
                        className="glass-input mt-2 h-8 w-full px-2.5 text-xs"
                      />
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <span>Notice Compliance:</span>
                <span className="text-right font-semibold">
                  {calc.noticeCompliance.replace(/_/g, " ")}
                </span>
                <span>
                  Final Cycle ({calc.chargeableDays}/{calc.totalCycleDays} days):
                </span>
                <span className="text-right font-semibold tabular-nums">
                  <MoneyText paise={calc.effectiveFinalRentPaise} />
                </span>
                <span>Already Paid for Final Cycle:</span>
                <span className="text-right font-semibold tabular-nums">
                  <MoneyText paise={preview.finalCyclePaidPaise} />
                </span>
                <span>Previous Rent Arrears:</span>
                <span className="text-right font-semibold tabular-nums">
                  <MoneyText paise={calc.previousRentArrearsPaise} />
                </span>
                <span>Pending Electricity:</span>
                <span className="text-right font-semibold tabular-nums">
                  <MoneyText
                    paise={calc.pendingElectricityPaise + calc.provisionalElectricityPaise}
                  />
                </span>
                <span>One-time Checkout Cleaning:</span>
                <span className="text-right font-semibold tabular-nums">
                  <MoneyText paise={calc.effectiveCleaningChargePaise} />
                </span>
                <span>Available Security Deposit:</span>
                <span className="text-right font-semibold text-[var(--accent-ink)] tabular-nums">
                  <MoneyText paise={calc.availableDepositPaise} />
                </span>
                <span>Eligible Credits (Advance + Excess Rent):</span>
                <span className="text-right font-semibold text-[var(--success-ink)] tabular-nums">
                  <MoneyText paise={calc.eligibleCreditsPaise} />
                </span>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--glass-border)] pt-2.5 text-sm font-bold">
                <span>
                  {calc.settlementBalancePaise >= 0
                    ? "Net Refund Payable to Tenant"
                    : "Additional Amount Recoverable"}
                </span>
                <span
                  className={
                    calc.settlementBalancePaise >= 0
                      ? "text-[var(--success-ink)]"
                      : "text-[var(--danger-ink)]"
                  }
                >
                  <MoneyText paise={Math.abs(calc.settlementBalancePaise)} />
                </span>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={waiveNotice}
                    onChange={(e) => setWaiveNotice(e.target.checked)}
                  />
                  <span>
                    Owner Override: Waive full-month insufficient-notice rule (prorate final cycle)
                  </span>
                </label>
                {waiveNotice && (
                  <input
                    placeholder="Override reason (required)"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    className="glass-input h-9 w-full px-3 text-xs"
                  />
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setCheckoutOpen(false)}
              className="glass-button-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || !calc}
              onClick={() => setConfirmCheckoutMode({ finalizeNow: false })}
              className="glass-button-secondary px-4 py-2 text-xs font-semibold disabled:opacity-40"
            >
              Submit for Owner Approval
            </button>
            <button
              type="button"
              disabled={submitting || !calc}
              onClick={() => setConfirmCheckoutMode({ finalizeNow: true })}
              className="glass-button-primary px-4 py-2 text-xs font-semibold"
            >
              {submitting ? "Finalizing..." : "Approve & Complete Physical Checkout"}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Refund Payment Modal */}
      <ModalDialog
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title="Record Actual Refund Payment"
        subtitle="Records deposit refund liability repayment (distinct from settlement approval)"
      >
        <form noValidate onSubmit={handleRequestRefundSubmit} className="space-y-4">
          <p className="text-xs">
            Payable refund to <strong>{refundTarget?.tenantName}</strong>:{" "}
            <MoneyText
              paise={
                (refundTarget?.settlementBalancePaise || 0) -
                (refundTarget?.actualRefundPaidPaise || 0)
              }
              className="font-bold text-[var(--success-ink)]"
            />
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Refund Date *</label>
              <input
                type="date"
                value={refundDate}
                onChange={(e) => {
                  setRefundDate(e.target.value);
                  if (refundErrors.refundDate) setRefundErrors({});
                }}
                className={`glass-input h-10 w-full px-3 text-sm ${
                  refundErrors.refundDate ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={refundErrors.refundDate} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Method</label>
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as typeof refundMethod)}
                className="glass-input h-10 w-full px-3 text-sm"
              >
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Transaction Reference</label>
            <input
              value={refundRef}
              onChange={(e) => setRefundRef(e.target.value)}
              className="glass-input h-10 w-full px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRefundTarget(null)}
              className="glass-button-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="glass-button-primary px-4 py-2 text-sm font-semibold"
            >
              {submitting ? "Recording..." : "Confirm Refund Paid"}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ReasonPromptDialog
        open={Boolean(withdrawNoticeId)}
        onClose={() => setWithdrawNoticeId(null)}
        onSubmit={(reason) => {
          if (withdrawNoticeId) void executeWithdrawNotice(withdrawNoticeId, reason);
        }}
        title="Withdraw Vacating Notice"
        subtitle="Restores the tenancy to Active status without releasing their cot"
        fieldLabel="Withdrawal Reason"
        placeholder="e.g. Tenant decided to extend stay"
        confirmLabel="Withdraw Notice"
        loading={submitting}
      />

      <ConfirmDialog
        open={Boolean(confirmCheckoutMode)}
        onClose={() => setConfirmCheckoutMode(null)}
        onConfirm={() => {
          if (confirmCheckoutMode)
            void handleFinalizeCheckout(confirmCheckoutMode.finalizeNow);
        }}
        loading={submitting}
        title={
          confirmCheckoutMode?.finalizeNow
            ? "Approve & Complete Physical Checkout"
            : "Submit Checkout Settlement for Approval"
        }
        message={
          confirmCheckoutMode?.finalizeNow
            ? `Finalize settlement (${
                calc
                  ? calc.settlementBalancePaise >= 0
                    ? `Refund ${formatINR(calc.settlementBalancePaise)}`
                    : `Recoverable ${formatINR(Math.abs(calc.settlementBalancePaise))}`
                  : ""
              }) and release cot as Vacant?`
            : "Submit this settlement preview for owner approval before marking the cot vacant?"
        }
        consequences={
          confirmCheckoutMode?.finalizeNow
            ? [
                "Stops recurring monthly rent generation after vacating date.",
                "Releases the tenant's cot immediately to Vacant.",
                "Generates an immutable PDF settlement statement.",
              ]
            : ["Cot remains occupied until physical checkout is approved."]
        }
        confirmLabel={
          confirmCheckoutMode?.finalizeNow
            ? "Finalize Checkout"
            : "Submit for Approval"
        }
      />

      <ConfirmDialog
        open={confirmRefundOpen}
        onClose={() => setConfirmRefundOpen(false)}
        onConfirm={() => void executeRecordRefund()}
        loading={submitting}
        title="Confirm Deposit Refund Payment"
        message={`Record actual refund payout of ${formatINR(
          Math.max(
            0,
            (refundTarget?.settlementBalancePaise || 0) -
              (refundTarget?.actualRefundPaidPaise || 0)
          )
        )} to ${refundTarget?.tenantName ?? "resident"} via ${refundMethod}?`}
        consequences={[
          "Marks this deposit refund liability as Settled.",
          "Recorded permanently in the financial ledger (non-deletable).",
        ]}
        confirmLabel="Record Refund Paid"
      />
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-[var(--text-secondary)]">
          Loading checkout...
        </div>
      }
    >
      <CheckoutInner />
    </Suspense>
  );
}
