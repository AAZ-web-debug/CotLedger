"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Download, Plus, RefreshCw, RotateCcw } from "lucide-react";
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

function RentPaymentsInner() {
  const params = useSearchParams();
  const initialAction = params.get("action");
  const initialTenancyId = params.get("tenancyId") || "";

  const [tab, setTab] = useState<"charges" | "payments" | "jobs">("charges");
  const [billingData, setBillingData] = useState<any>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [reconciling, setReconciling] = useState(false);

  // Payment modal
  const [payOpen, setPayOpen] = useState(initialAction === "record");
  const [tenancyId, setTenancyId] = useState(initialTenancyId);
  const [category, setCategory] = useState<
    "RENT" | "ELECTRICITY" | "SECURITY_DEPOSIT" | "OTHER_CHARGES" | "ADVANCE_CREDIT" | "COMBINED"
  >("RENT");
  const [amountRupees, setAmountRupees] = useState("2000");
  const [paymentDate, setPaymentDate] = useState(todayIST());
  const [paymentMethod, setPaymentMethod] = useState<"UPI" | "CASH" | "BANK_TRANSFER" | "OTHER">("UPI");
  const [transactionRef, setTransactionRef] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [idemKey, setIdemKey] = useState(() => crypto.randomUUID());

  // Reversal modal
  const [reverseTarget, setReverseTarget] = useState<any>(null);
  const [reverseReason, setReverseReason] = useState("");

  async function loadAll() {
    try {
      const [bRes, pRes] = await Promise.all([
        fetch("/api/billing"),
        fetch("/api/payments"),
      ]);
      const [bJson, pJson] = await Promise.all([bRes.json(), pRes.json()]);
      setBillingData(bJson);
      setPayments(pJson.payments || []);
      if (!tenancyId && bJson.activeTenancies?.[0]) {
        setTenancyId(bJson.activeTenancies[0].tenancyId);
      }
    } catch {
      toast.error("Failed to load billing & payment data");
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

  async function handleReconcile() {
    setReconciling(true);
    try {
      const res = await fetch("/api/billing/reconcile", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success(`Rent reconciliation completed (${json.chargesCreated} new charge(s))`);
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reconciliation failed");
    } finally {
      setReconciling(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenancyId,
          paymentCategory: category,
          amountPaise: rupeesToPaise(amountRupees),
          paymentDate,
          paymentMethod,
          transactionRef: transactionRef || null,
          notes: notes || null,
          idempotencyKey: idemKey,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      if (json.duplicateRefWarning) {
        toast.warning(json.duplicateRefWarning);
      }
      toast.success("Payment recorded and receipt generated");
      setPayOpen(false);
      setTransactionRef("");
      setNotes("");
      setIdemKey(crypto.randomUUID());
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Payment failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReversePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!reverseTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/payments/${reverseTarget.id}/reverse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reverseReason }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success("Payment reversed and original ledger preserved");
      setReverseTarget(null);
      setReverseReason("");
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reversal failed");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !billingData) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-12 w-72" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  const openChargesForSelected = (billingData.charges || []).filter(
    (c: any) => c.tenancyId === tenancyId && !c.isReversed && c.outstandingPaise > 0
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rent & Payments"
        subtitle="Individual joining-date rental cycles, charge allocations, and immutable payment ledger"
        actions={
          <>
            <button
              type="button"
              onClick={handleReconcile}
              disabled={reconciling}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-elevated)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${reconciling ? "animate-spin" : ""}`} aria-hidden="true" />
              Run Rent Generation
            </button>
            <button
              type="button"
              onClick={() => {
                setIdemKey(crypto.randomUUID());
                setPayOpen(true);
              }}
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Record Payment
            </button>
          </>
        }
      />

      <div className="flex gap-1.5">
        {(
          [
            { id: "charges", label: `Charges (${billingData.charges?.length || 0})` },
            { id: "payments", label: `Payments (${payments.length})` },
            { id: "jobs", label: "Billing Job Runs" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-medium ${
              tab === t.id
                ? "bg-blue-600 text-white"
                : "bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "charges" && (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-xs text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Tenant</th>
                  <th scope="col" className="px-4 py-3 font-medium">Type &amp; Period</th>
                  <th scope="col" className="px-4 py-3 font-medium">Due Date</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Billed</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Paid</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Outstanding</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {billingData.charges.map((c: any) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3">
                      <Link href={`/tenants/${c.tenancyId}`} className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                        {c.tenantName}
                      </Link>
                      <p className="text-xs text-[var(--text-secondary)]">{c.bedCode}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium">{c.chargeType.replace(/_/g, " ")}</p>
                      <p className="text-[var(--text-secondary)]">{c.description}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {formatIndianDate(c.dueDate)}
                      {c.overdueDays > 0 && <span className="ml-1 text-red-600">({c.overdueDays}d)</span>}
                    </td>
                    <td className="px-4 py-3 text-right"><MoneyText paise={c.adjustedAmountPaise} /></td>
                    <td className="px-4 py-3 text-right"><MoneyText paise={c.paidPaise} /></td>
                    <td className="px-4 py-3 text-right font-semibold"><MoneyText paise={c.outstandingPaise} /></td>
                    <td className="px-4 py-3">
                      <StatusBadge label={c.status.replace(/_/g, " ")} variant={statusToVariant(c.status)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === "payments" && (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-xs text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Date</th>
                  <th scope="col" className="px-4 py-3 font-medium">Tenant</th>
                  <th scope="col" className="px-4 py-3 font-medium">Category &amp; Method</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Amount</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {payments.map((p) => (
                  <tr key={p.id} className={p.isReversed ? "opacity-60" : ""}>
                    <td className="px-4 py-3 text-xs">{formatIndianDate(p.paymentDate)}</td>
                    <td className="px-4 py-3">
                      <Link href={`/tenants/${p.tenancyId}`} className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                        {p.tenantName}
                      </Link>
                      <p className="text-xs text-[var(--text-secondary)]">{p.bedCode}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium">{p.paymentCategory.replace(/_/g, " ")} • {p.paymentMethod}</p>
                      <p className="text-[var(--text-secondary)]">
                        {p.transactionRef ? `Ref: ${p.transactionRef}` : "No ref"}
                        {p.isReversed ? ` • REVERSED: ${p.reversalReason}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      <MoneyText paise={p.amountPaise} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {p.receiptId && (
                        <a
                          href={`/api/receipts/${p.receiptId}/pdf`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          Receipt
                        </a>
                      )}
                      {!p.isReversed && (
                        <button
                          type="button"
                          onClick={() => setReverseTarget(p)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          Reverse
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

      {tab === "jobs" && (
        <Card>
          <h2 className="mb-3 text-base font-semibold">Scheduled Billing Job History</h2>
          <div className="space-y-2">
            {billingData.jobRuns.map((j: any) => (
              <div key={j.id} className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                <div>
                  <p className="font-semibold">{j.jobName} ({j.triggeredBy})</p>
                  <p className="text-[var(--text-secondary)]">
                    Processed {j.tenanciesProcessed} tenancies • Created {j.chargesCreated} charge(s)
                  </p>
                </div>
                <StatusBadge label={j.status} variant={statusToVariant(j.status)} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Record Payment Modal */}
      <ModalDialog
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Record Payment"
        subtitle="Allocates oldest-first within category or stores unapplied advance credit"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div>
            <label htmlFor="pay-tenant" className="mb-1 block text-xs font-medium">Tenant *</label>
            <select
              id="pay-tenant"
              required
              value={tenancyId}
              onChange={(e) => setTenancyId(e.target.value)}
              className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm"
            >
              {(billingData.activeTenancies || []).map((t: any) => (
                <option key={t.tenancyId} value={t.tenancyId}>
                  {t.tenantName} ({t.bedCode})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pay-cat" className="mb-1 block text-xs font-medium">Payment Category *</label>
              <select
                id="pay-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as typeof category)}
                className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm"
              >
                <option value="RENT">Rent</option>
                <option value="ELECTRICITY">Electricity</option>
                <option value="SECURITY_DEPOSIT">Security Deposit</option>
                <option value="OTHER_CHARGES">Other Charges</option>
                <option value="ADVANCE_CREDIT">Advance Credit</option>
                <option value="COMBINED">Combined (Rent + Electricity + Other)</option>
              </select>
            </div>
            <div>
              <label htmlFor="pay-amt" className="mb-1 block text-xs font-medium">Amount Received (₹) *</label>
              <input
                id="pay-amt"
                required
                inputMode="decimal"
                value={amountRupees}
                onChange={(e) => setAmountRupees(e.target.value)}
                className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="pay-date" className="mb-1 block text-xs font-medium">Payment Date *</label>
              <input id="pay-date" type="date" required value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="pay-method" className="mb-1 block text-xs font-medium">Method *</label>
              <select id="pay-method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="pay-ref" className="mb-1 block text-xs font-medium">Transaction Reference / UTR</label>
            <input id="pay-ref" value={transactionRef} onChange={(e) => setTransactionRef(e.target.value)} placeholder="External UPI/NEFT ref (manual recording)" className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>

          {openChargesForSelected.length > 0 && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-xs">
              <p className="font-semibold mb-1.5">Open Charges Preview (Oldest First):</p>
              <ul className="space-y-1">
                {openChargesForSelected.slice(0, 4).map((c: any) => (
                  <li key={c.id} className="flex justify-between">
                    <span className="truncate pr-2">{c.description}</span>
                    <MoneyText paise={c.outstandingPaise} className="font-medium shrink-0" />
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <label htmlFor="pay-notes" className="mb-1 block text-xs font-medium">Notes</label>
            <input id="pay-notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayOpen(false)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={submitting || !tenancyId} className="btn-primary px-4 py-2 text-sm font-semibold">
              {submitting ? "Saving..." : "Confirm Payment"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Reversal Modal */}
      <ModalDialog
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title="Reverse Payment (Owner Only)"
        subtitle="Preserves original payment record and restores open charge balances"
      >
        <form onSubmit={handleReversePayment} className="space-y-4">
          <p className="text-xs text-[var(--text-secondary)]">
            Reversing <MoneyText paise={reverseTarget?.amountPaise || 0} className="font-semibold text-[var(--text-primary)]" /> from {reverseTarget?.tenantName}.
          </p>
          <div>
            <label htmlFor="rev-reason" className="mb-1 block text-xs font-medium">Reason for Reversal *</label>
            <input id="rev-reason" required minLength={5} value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} placeholder="e.g. Duplicate UPI entry" className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReverseTarget(null)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={submitting} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white">
              {submitting ? "Reversing..." : "Confirm Reversal"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

export default function RentPaymentsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[var(--text-secondary)]">Loading rent & payments...</div>}>
      <RentPaymentsInner />
    </Suspense>
  );
}
