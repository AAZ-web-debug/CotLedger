"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, Download, FileCheck, Plus } from "lucide-react";
import {
  Card,
  MoneyText,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { rupeesToPaise } from "@/lib/money/paise";
import { toast } from "sonner";

function CheckoutInner() {
  const params = useSearchParams();
  const initialTenancyId = params.get("tenancyId") || "";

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
  const [refundMethod, setRefundMethod] = useState<"UPI" | "BANK_TRANSFER" | "CASH" | "OTHER">("UPI");
  const [refundRef, setRefundRef] = useState("");

  async function loadAll() {
    try {
      const [bRes, sRes, nRes] = await Promise.all([
        fetch("/api/billing"),
        fetch("/api/settlements"),
        fetch("/api/notices"),
      ]);
      const [bJson, sJson, nJson] = await Promise.all([
        bRes.json(),
        sRes.json(),
        nRes.json(),
      ]);
      const tenancies = bJson.activeTenancies || [];
      setActiveTenancies(tenancies);
      setSettlements(sJson.settlements || []);
      setNotices(nJson.notices || []);
      if (!coTenancyId && tenancies[0]) setCoTenancyId(tenancies[0].tenancyId);
      if (!noticeTenancyId && tenancies[0]) setNoticeTenancyId(tenancies[0].tenancyId);
    } catch {
      toast.error("Failed to load checkout & notice data");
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
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success("Vacating notice recorded (bed stays occupied until physical checkout)");
      setNoticeOpen(false);
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit notice");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWithdrawNotice(id: string) {
    const reason = window.prompt("Reason for withdrawing notice:");
    if (!reason) return;
    const res = await fetch(`/api/notices/${id}/withdraw`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    if (res.ok) {
      toast.success("Notice withdrawn and tenant restored to active status");
      loadAll();
    } else {
      toast.error("Failed to withdraw notice");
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
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setPreview(json);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Preview failed");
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
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success(
        finalizeNow
          ? "Checkout finalized, cot released as vacant, and settlement statement generated!"
          : "Settlement submitted for owner approval"
      );
      setCheckoutOpen(false);
      setPreview(null);
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Checkout failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordRefund(e: React.FormEvent) {
    e.preventDefault();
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
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success("Actual refund payment recorded — settlement marked Settled");
      setRefundTarget(null);
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Refund recording failed");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-12 w-72" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  const calc = preview?.calculation;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notice & Checkout Settlements"
        subtitle="1-month notice (+7d tolerance), 6-month lock-in check, ₹250 one-time cleaning, and separate refund execution"
        actions={
          <>
            <button
              type="button"
              onClick={() => setNoticeOpen(true)}
              disabled={activeTenancies.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Record Notice
            </button>
            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              disabled={activeTenancies.length === 0}
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
            >
              <FileCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Start Checkout Settlement
            </button>
          </>
        }
      />

      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={() => setTab("settlements")}
          className={`rounded-xl px-3.5 py-1.5 text-xs font-medium ${
            tab === "settlements" ? "bg-blue-600 text-white" : "bg-[var(--bg-card)] border border-[var(--border-subtle)]"
          }`}
        >
          Final Settlements ({settlements.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("notices")}
          className={`rounded-xl px-3.5 py-1.5 text-xs font-medium ${
            tab === "notices" ? "bg-blue-600 text-white" : "bg-[var(--bg-card)] border border-[var(--border-subtle)]"
          }`}
        >
          Vacating Notices ({notices.length})
        </button>
      </div>

      {tab === "settlements" && (
        <div className="space-y-4">
          {settlements.length === 0 ? (
            <Card>
              <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
                No settlements created yet.
              </p>
            </Card>
          ) : (
            settlements.map((s) => (
              <Card key={s.id} className="p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--border-subtle)] pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold">
                        {s.tenantName} ({s.bedCode})
                      </h2>
                      <StatusBadge label={s.status.replace(/_/g, " ")} variant={statusToVariant(s.status)} />
                      <StatusBadge label={s.noticeCompliance.replace(/_/g, " ")} variant={statusToVariant(s.noticeCompliance)} />
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      Vacated: {formatIndianDate(s.actualVacatingDate)} • Final cycle days: {s.chargeableDays}/{s.totalCycleDays} • Lock-in: {s.lockInCompliant ? "Completed" : "Early Checkout"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {s.status === "REFUND_PENDING" && (
                      <button
                        type="button"
                        onClick={() => setRefundTarget(s)}
                        className="btn-primary inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold"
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
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-elevated)]"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Statement PDF
                      </a>
                    )}
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
                  <div>
                    <p className="text-[var(--text-secondary)]">Deposit Held</p>
                    <p className="font-semibold"><MoneyText paise={s.availableDepositPaise} /></p>
                  </div>
                  <div>
                    <p className="text-[var(--text-secondary)]">Final Cycle Rent</p>
                    <p className="font-semibold"><MoneyText paise={s.overriddenFinalRentPaise ?? s.calculatedFinalRentPaise} /></p>
                  </div>
                  <div>
                    <p className="text-[var(--text-secondary)]">Electricity &amp; Arrears</p>
                    <p className="font-semibold"><MoneyText paise={s.previousRentArrearsPaise + s.pendingElectricityPaise + s.provisionalElectricityPaise} /></p>
                  </div>
                  <div>
                    <p className="text-[var(--text-secondary)]">Cleaning &amp; Other</p>
                    <p className="font-semibold"><MoneyText paise={(s.overriddenCleaningPaise ?? s.cleaningChargePaise) + s.otherDeductionsPaise} /></p>
                  </div>
                  <div>
                    <p className="text-[var(--text-secondary)]">
                      {s.settlementBalancePaise >= 0 ? "Refund Payable" : "Recoverable"}
                    </p>
                    <p className={`text-sm font-bold ${s.settlementBalancePaise >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                      <MoneyText paise={Math.abs(s.settlementBalancePaise)} />
                    </p>
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === "notices" && (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-xs text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Tenant</th>
                  <th scope="col" className="px-4 py-3 font-medium">Submitted</th>
                  <th scope="col" className="px-4 py-3 font-medium">Expected Vacating</th>
                  <th scope="col" className="px-4 py-3 font-medium">Compliant / Tolerated</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {notices.map((n) => (
                  <tr key={n.id}>
                    <td className="px-4 py-3 font-medium">{n.tenantName} ({n.bedCode})</td>
                    <td className="px-4 py-3 text-xs">{formatIndianDate(n.submissionDate)}</td>
                    <td className="px-4 py-3 text-xs">{formatIndianDate(n.expectedVacatingDate)}</td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {formatIndianDate(n.fullyCompliantDate)} (tol: {formatIndianDate(n.earliestToleratedDate)})
                    </td>
                    <td className="px-4 py-3"><StatusBadge label={n.status.replace(/_/g, " ")} variant={statusToVariant(n.status)} /></td>
                    <td className="px-4 py-3 text-right">
                      {n.status !== "COMPLETED" && n.status !== "WITHDRAWN" && (
                        <button type="button" onClick={() => handleWithdrawNotice(n.id)} className="text-xs text-red-600 hover:underline">
                          Withdraw
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Notice Modal */}
      <ModalDialog open={noticeOpen} onClose={() => setNoticeOpen(false)} title="Submit Vacating Notice">
        <form onSubmit={handleSubmitNotice} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Tenant *</label>
            <select value={noticeTenancyId} onChange={(e) => setNoticeTenancyId(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
              {activeTenancies.map((t) => (
                <option key={t.tenancyId} value={t.tenancyId}>{t.tenantName} ({t.bedCode})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Notice Submission Date *</label>
              <input type="date" required value={noticeSubDate} onChange={(e) => setNoticeSubDate(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Expected Vacating Date *</label>
              <input type="date" required value={noticeExpDate} onChange={(e) => setNoticeExpDate(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Notes</label>
            <input value={noticeNotes} onChange={(e) => setNoticeNotes(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNoticeOpen(false)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary px-4 py-2 text-sm font-semibold">Save Notice</button>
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
              <select value={coTenancyId} onChange={(e) => { setCoTenancyId(e.target.value); setPreview(null); }} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
                {activeTenancies.map((t) => (
                  <option key={t.tenancyId} value={t.tenancyId}>{t.tenantName} ({t.bedCode})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Actual Vacating Date *</label>
              <input type="date" value={actualVacatingDate} onChange={(e) => { setActualVacatingDate(e.target.value); setLastChargeableDate(e.target.value); }} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Last Chargeable Occupancy Day *</label>
              <input type="date" value={lastChargeableDate} onChange={(e) => setLastChargeableDate(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Provisional Electricity (₹, if final bill pending)</label>
              <input inputMode="decimal" value={provisionalElecRupees} onChange={(e) => setProvisionalElecRupees(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm tabular-nums" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Damage / Other Label</label>
                <input value={damageLabel} onChange={(e) => setDamageLabel(e.target.value)} placeholder="e.g. Key replacement" className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Amount (₹)</label>
                <input inputMode="decimal" value={damageRupees} onChange={(e) => setDamageRupees(e.target.value)} placeholder="0" className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-xs tabular-nums" />
              </div>
            </div>
          </div>

          <button type="button" onClick={handlePreviewSettlement} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold">
            Calculate Settlement Preview
          </button>

          {calc && (
            <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 text-xs">
              {!calc.lockInCompliant && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">
                      Early Checkout Warning: 6-month minimum stay completes on {formatIndianDate(calc.minimumStayCompletionDate)}.
                    </p>
                    <label className="mt-2 flex items-center gap-2">
                      <input type="checkbox" checked={earlyApproved} onChange={(e) => setEarlyApproved(e.target.checked)} />
                      <span>Owner approves early checkout exception</span>
                    </label>
                    {earlyApproved && (
                      <input
                        placeholder="Owner approval reason (required)"
                        value={earlyReason}
                        onChange={(e) => setEarlyReason(e.target.value)}
                        className="mt-2 h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-xs"
                      />
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <span>Notice Compliance:</span>
                <span className="font-semibold text-right">{calc.noticeCompliance.replace(/_/g, " ")}</span>
                <span>Final Cycle ({calc.chargeableDays}/{calc.totalCycleDays} days):</span>
                <span className="font-semibold text-right"><MoneyText paise={calc.effectiveFinalRentPaise} /></span>
                <span>Already Paid for Final Cycle:</span>
                <span className="font-semibold text-right"><MoneyText paise={preview.finalCyclePaidPaise} /></span>
                <span>Previous Rent Arrears:</span>
                <span className="font-semibold text-right"><MoneyText paise={calc.previousRentArrearsPaise} /></span>
                <span>Pending Electricity:</span>
                <span className="font-semibold text-right"><MoneyText paise={calc.pendingElectricityPaise + calc.provisionalElectricityPaise} /></span>
                <span>One-time Checkout Cleaning:</span>
                <span className="font-semibold text-right"><MoneyText paise={calc.effectiveCleaningChargePaise} /></span>
                <span>Available Security Deposit:</span>
                <span className="font-semibold text-right text-blue-600"><MoneyText paise={calc.availableDepositPaise} /></span>
                <span>Eligible Credits (Advance + Excess Rent):</span>
                <span className="font-semibold text-right text-emerald-600"><MoneyText paise={calc.eligibleCreditsPaise} /></span>
              </div>

              <div className="border-t border-[var(--border-subtle)] pt-2 flex items-center justify-between text-sm font-bold">
                <span>{calc.settlementBalancePaise >= 0 ? "Net Refund Payable to Tenant" : "Additional Amount Recoverable"}</span>
                <span className={calc.settlementBalancePaise >= 0 ? "text-emerald-600" : "text-red-600"}>
                  <MoneyText paise={Math.abs(calc.settlementBalancePaise)} />
                </span>
              </div>

              <div className="pt-1 space-y-2">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={waiveNotice} onChange={(e) => setWaiveNotice(e.target.checked)} />
                  <span>Owner Override: Waive full-month insufficient-notice rule (prorate final cycle)</span>
                </label>
                {waiveNotice && (
                  <input
                    placeholder="Override reason (required)"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs"
                  />
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setCheckoutOpen(false)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancel</button>
            <button
              type="button"
              disabled={submitting || !calc}
              onClick={() => handleFinalizeCheckout(false)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold disabled:opacity-40"
            >
              Submit for Owner Approval
            </button>
            <button
              type="button"
              disabled={submitting || !calc}
              onClick={() => handleFinalizeCheckout(true)}
              className="btn-primary px-4 py-2 text-xs font-semibold"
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
        <form onSubmit={handleRecordRefund} className="space-y-4">
          <p className="text-xs">
            Payable refund to <strong>{refundTarget?.tenantName}</strong>:{" "}
            <MoneyText paise={(refundTarget?.settlementBalancePaise || 0) - (refundTarget?.actualRefundPaidPaise || 0)} className="font-bold text-emerald-600" />
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Refund Date</label>
              <input type="date" required value={refundDate} onChange={(e) => setRefundDate(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Method</label>
              <select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as typeof refundMethod)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Transaction Reference</label>
            <input value={refundRef} onChange={(e) => setRefundRef(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRefundTarget(null)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary px-4 py-2 text-sm font-semibold">
              {submitting ? "Recording..." : "Confirm Refund Paid"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[var(--text-secondary)]">Loading checkout...</div>}>
      <CheckoutInner />
    </Suspense>
  );
}
