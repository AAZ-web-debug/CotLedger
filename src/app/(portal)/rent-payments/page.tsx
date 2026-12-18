"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CreditCard,
  Download,
  Plus,
  RefreshCw,
  RotateCcw,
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
import { ConfirmDialog, ModalDialog, SideDrawer } from "@/components/ui/modal-dialog";
import { InlineFieldError, notify } from "@/components/ui/feedback";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { formatINR, rupeesToPaise } from "@/lib/money/paise";
import { fromCaughtError, readApiResponse } from "@/lib/errors/client-errors";

function RentPaymentsInner() {
  const params = useSearchParams();
  const initialAction = params.get("action");
  const initialTenancyId = params.get("tenancyId") || params.get("record") || "";

  const [tab, setTab] = useState<"charges" | "payments" | "jobs">("charges");
  const [billingData, setBillingData] = useState<any>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [reconciling, setReconciling] = useState(false);

  // Filters
  const [filterStatus, setFilterStatus] = useState("ALL");
  const [filterType, setFilterType] = useState("ALL");

  // Record Payment Drawer
  const [payOpen, setPayOpen] = useState(
    initialAction === "record" || Boolean(params.get("record"))
  );
  const [tenancyId, setTenancyId] = useState(initialTenancyId);
  const [category, setCategory] = useState<
    | "RENT"
    | "ELECTRICITY"
    | "SECURITY_DEPOSIT"
    | "OTHER_CHARGES"
    | "ADVANCE_CREDIT"
    | "COMBINED"
  >("RENT");
  const [amountRupees, setAmountRupees] = useState("2000");
  const [paymentDate, setPaymentDate] = useState(todayIST());
  const [paymentMethod, setPaymentMethod] = useState<
    "UPI" | "CASH" | "BANK_TRANSFER" | "OTHER"
  >("UPI");
  const [transactionRef, setTransactionRef] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [idemKey, setIdemKey] = useState(() => crypto.randomUUID());

  // Reversal modal & validation
  const [reverseTarget, setReverseTarget] = useState<any>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [payErrors, setPayErrors] = useState<Record<string, string>>({});
  const [reverseError, setReverseError] = useState("");
  const [confirmReverseOpen, setConfirmReverseOpen] = useState(false);

  async function loadAll() {
    try {
      const [bRes, pRes] = await Promise.all([
        fetch("/api/billing", { cache: "no-store" }),
        fetch("/api/payments", { cache: "no-store" }),
      ]);
      const [bParsed, pParsed] = await Promise.all([
        readApiResponse<any>(bRes, "Unable to load billing data."),
        readApiResponse<any>(pRes, "Unable to load payment records."),
      ]);
      if (!bParsed.ok || !pParsed.ok) {
        notify.error("Could not load rent & payment records");
        return;
      }
      setBillingData(bParsed.data);
      setPayments(pParsed.data.payments || []);
      if (!tenancyId && bParsed.data.activeTenancies?.[0]) {
        setTenancyId(bParsed.data.activeTenancies[0].tenancyId);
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

  async function handleReconcile() {
    setReconciling(true);
    try {
      const res = await fetch("/api/billing/reconcile", { method: "POST" });
      const parsed = await readApiResponse<{ chargesCreated: number }>(
        res,
        "Rent reconciliation could not be completed."
      );
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        "Rent reconciliation completed",
        `${parsed.data.chargesCreated} new monthly rent charge(s) generated.`
      );
      await loadAll();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setReconciling(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!tenancyId) errs.tenancyId = "Select the resident making this payment.";
    const rupeeNum = Number(amountRupees);
    if (!amountRupees.trim() || !Number.isFinite(rupeeNum) || rupeeNum <= 0) {
      errs.amountRupees = "Enter a positive payment amount in ₹.";
    }
    if (!paymentDate) errs.paymentDate = "Select the actual payment receipt date.";
    if (Object.keys(errs).length > 0) {
      setPayErrors(errs);
      return;
    }
    setPayErrors({});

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
      const parsed = await readApiResponse<{ duplicateRefWarning?: string }>(
        res,
        "The payment could not be recorded. Your entered details have been preserved."
      );
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      if (parsed.data.duplicateRefWarning) {
        notify.warning("Duplicate reference notice", parsed.data.duplicateRefWarning);
      }
      notify.success("Payment recorded", "Receipt generated and charges allocated.");
      setPayOpen(false);
      setTransactionRef("");
      setNotes("");
      setIdemKey(crypto.randomUUID());
      await loadAll();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleRequestReverse(e: React.FormEvent) {
    e.preventDefault();
    if (!reverseTarget) return;
    if (reverseReason.trim().length < 5) {
      setReverseError("Enter a clear audit reason (at least 5 characters).");
      return;
    }
    setReverseError("");
    setConfirmReverseOpen(true);
  }

  async function executeReversePayment() {
    if (!reverseTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/payments/${reverseTarget.id}/reverse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reverseReason.trim() }),
      });
      const parsed = await readApiResponse(res, "Unable to reverse payment.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        "Payment reversed",
        "Original entry retained for audit and open charges restored."
      );
      setConfirmReverseOpen(false);
      setReverseTarget(null);
      setReverseReason("");
      await loadAll();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  const summary = useMemo(() => {
    const charges = (billingData?.charges || []).filter((c: any) => !c.isReversed);
    const totalBilled = charges.reduce((s: number, c: any) => s + c.adjustedAmountPaise, 0);
    const totalCollected = charges.reduce((s: number, c: any) => s + c.paidPaise, 0);
    const totalPending = charges.reduce((s: number, c: any) => s + c.outstandingPaise, 0);
    const totalOverdue = charges
      .filter((c: any) => c.status === "OVERDUE")
      .reduce((s: number, c: any) => s + c.outstandingPaise, 0);
    return { totalBilled, totalCollected, totalPending, totalOverdue };
  }, [billingData]);

  const filteredCharges = useMemo(() => {
    const raw = billingData?.charges || [];
    return raw.filter((c: any) => {
      if (filterStatus !== "ALL" && c.status !== filterStatus) return false;
      if (filterType !== "ALL" && c.chargeType !== filterType) return false;
      return true;
    });
  }, [billingData, filterStatus, filterType]);

  if (loading || !billingData) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-14 w-72" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  const openChargesForSelected = (billingData.charges || []).filter(
    (c: any) => c.tenancyId === tenancyId && !c.isReversed && c.outstandingPaise > 0
  );
  const enteredAmountPaise = (() => {
    try {
      return rupeesToPaise(amountRupees || "0");
    } catch {
      return 0;
    }
  })();
  const openTotalForSelected = openChargesForSelected.reduce((s: number, c: any) => s + c.outstandingPaise, 0);
  const excessOrCreditPaise = Math.max(0, enteredAmountPaise - openTotalForSelected);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Financial Operations"
        title="Rent & Payments"
        subtitle="Individual anchor-day rental cycles, partial & advance allocations, receipt PDFs, and immutable payment ledger."
        actions={
          <>
            <button
              type="button"
              onClick={handleReconcile}
              disabled={reconciling}
              className="glass-button-secondary inline-flex h-10 items-center gap-1.5 px-3.5 text-xs font-medium disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${reconciling ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Run Rent Generation
            </button>
            <button
              type="button"
              onClick={() => {
                setIdemKey(crypto.randomUUID());
                setPayOpen(true);
              }}
              className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Record Payment
            </button>
          </>
        }
      />

      {/* Financial Summary Strip */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <MetricCard
          label="Total Billed Charges"
          value={<MoneyText paise={summary.totalBilled} />}
          tone="brand"
          subtext="Non-reversed accrued charges"
        />
        <MetricCard
          label="Allocated Collections"
          value={<MoneyText paise={summary.totalCollected} />}
          tone="success"
          subtext="Applied across charges"
        />
        <MetricCard
          label="Pending Balance"
          value={<MoneyText paise={summary.totalPending} />}
          tone={summary.totalPending > 0 ? "warning" : "neutral"}
          subtext="Total open charges"
        />
        <MetricCard
          label="Overdue Rent / Dues"
          value={<MoneyText paise={summary.totalOverdue} />}
          tone={summary.totalOverdue > 0 ? "danger" : "neutral"}
          subtext="Past due date"
        />
      </div>

      {/* Tabs + Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <GlassTabs
          ariaLabel="Billing ledger sections"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "charges", label: "Charges", count: billingData.charges?.length || 0 },
            { id: "payments", label: "Payments", count: payments.length },
            { id: "jobs", label: "Billing History", count: billingData.jobRuns?.length || 0 },
          ]}
        />

        {tab === "charges" && (
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter charge type"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="glass-input h-9 px-3 text-xs font-medium"
            >
              <option value="ALL">All Types</option>
              <option value="RENT">Rent</option>
              <option value="ELECTRICITY">Electricity</option>
              <option value="CLEANING">Cleaning</option>
              <option value="DAMAGE">Damage</option>
              <option value="OTHER">Other</option>
            </select>
            <select
              aria-label="Filter payment status"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="glass-input h-9 px-3 text-xs font-medium"
            >
              <option value="ALL">All Statuses</option>
              <option value="UNPAID">Unpaid</option>
              <option value="PARTIALLY_PAID">Partially Paid</option>
              <option value="OVERDUE">Overdue</option>
              <option value="PAID">Paid</option>
              <option value="UPCOMING">Upcoming</option>
            </select>
          </div>
        )}
      </div>

      {tab === "charges" && (
        filteredCharges.length === 0 ? (
          <EmptyState
            icon={<CreditCard className="h-6 w-6" aria-hidden="true" />}
            title="No charges recorded"
            description="Rent charges are generated automatically when tenants are onboarded or when recurring rent generation runs."
          />
        ) : (
          <div className="glass-table-wrap overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-xs text-[var(--text-secondary)]">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">Tenant</th>
                    <th scope="col" className="px-4 py-3 font-medium">Type &amp; Period</th>
                    <th scope="col" className="px-4 py-3 font-medium">Due Date</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Billed</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Paid</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Outstanding</th>
                    <th scope="col" className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]">
                  {filteredCharges.map((c: any) => (
                    <tr key={c.id} className="hover:bg-[var(--bg-elevated)]/40">
                      <td className="px-4 py-3">
                        <Link
                          href={`/tenants/${c.tenancyId}`}
                          className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent-ink)] hover:underline"
                        >
                          {c.tenantName}
                        </Link>
                        <p className="text-xs text-[var(--text-secondary)]">{c.bedCode}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-semibold">{c.chargeType.replace(/_/g, " ")}</p>
                        <p className="text-[var(--text-secondary)]">{c.description}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatIndianDate(c.dueDate)}
                        {c.overdueDays > 0 && (
                          <span className="ml-1.5 font-medium text-[var(--danger-ink)]">
                            ({c.overdueDays}d)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <MoneyText paise={c.adjustedAmountPaise} />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <MoneyText paise={c.paidPaise} />
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        <MoneyText paise={c.outstandingPaise} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          label={c.status.replace(/_/g, " ")}
                          variant={statusToVariant(c.status)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {tab === "payments" && (
        payments.length === 0 ? (
          <EmptyState
            icon={<CreditCard className="h-6 w-6" aria-hidden="true" />}
            title="No payments logged yet"
            description="Record an external UPI, cash, or bank transfer payment to generate receipts and allocate against open dues."
            action={
              <button
                type="button"
                onClick={() => {
                  setIdemKey(crypto.randomUUID());
                  setPayOpen(true);
                }}
                className="glass-button-primary px-4 py-2 text-xs font-semibold"
              >
                Record First Payment
              </button>
            }
          />
        ) : (
          <div className="glass-table-wrap overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-xs text-[var(--text-secondary)]">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">Date</th>
                    <th scope="col" className="px-4 py-3 font-medium">Tenant</th>
                    <th scope="col" className="px-4 py-3 font-medium">Category &amp; Method</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Amount</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]">
                  {payments.map((p) => (
                    <tr key={p.id} className={p.isReversed ? "opacity-55" : ""}>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        {formatIndianDate(p.paymentDate)}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/tenants/${p.tenancyId}`}
                          className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent-ink)] hover:underline"
                        >
                          {p.tenantName}
                        </Link>
                        <p className="text-xs text-[var(--text-secondary)]">{p.bedCode}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-semibold">
                          {p.paymentCategory.replace(/_/g, " ")} · {p.paymentMethod}
                        </p>
                        <p className="text-[var(--text-secondary)]">
                          {p.transactionRef ? `Ref: ${p.transactionRef}` : "No ref"}
                          {p.isReversed ? ` · REVERSED: ${p.reversalReason}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        <MoneyText paise={p.amountPaise} />
                      </td>
                      <td className="px-4 py-3 text-right space-x-3">
                        {p.receiptId && (
                          <a
                            href={`/api/receipts/${p.receiptId}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-ink)] hover:underline"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            Receipt
                          </a>
                        )}
                        {!p.isReversed && (
                          <button
                            type="button"
                            onClick={() => setReverseTarget(p)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--danger-ink)] hover:underline"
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
          </div>
        )
      )}

      {tab === "jobs" && (
        <GlassCard>
          <h2 className="mb-3 heading-section">Recurring Rent Billing Job History</h2>
          {billingData.jobRuns.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No scheduled or manual billing runs logged yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {billingData.jobRuns.map((j: any) => (
                <div
                  key={j.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3.5 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      {j.jobName} ({j.triggeredBy})
                    </p>
                    <p className="text-[var(--text-secondary)]">
                      Processed {j.tenanciesProcessed} tenancies · Created {j.chargesCreated} charge(s)
                    </p>
                  </div>
                  <StatusBadge label={j.status} variant={statusToVariant(j.status)} />
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {/* Guided Record Payment Side Drawer */}
      <SideDrawer
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Record External Payment"
        subtitle="Allocates oldest-first within category or creates unapplied advance credit"
      >
        <form noValidate onSubmit={handleRecordPayment} className="space-y-4">
          <div>
            <label htmlFor="pay-tenant" className="mb-1.5 block text-xs font-medium">
              Tenant *
            </label>
            <select
              id="pay-tenant"
              value={tenancyId}
              onChange={(e) => {
                setTenancyId(e.target.value);
                if (payErrors.tenancyId) setPayErrors((p) => ({ ...p, tenancyId: "" }));
              }}
              className={`glass-input h-10 w-full px-3 text-sm ${
                payErrors.tenancyId ? "!border-[#B81D1D]" : ""
              }`}
            >
              {(billingData.activeTenancies || []).map((t: any) => (
                <option key={t.tenancyId} value={t.tenancyId}>
                  {t.tenantName} ({t.bedCode})
                </option>
              ))}
            </select>
            <InlineFieldError message={payErrors.tenancyId} />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="pay-cat" className="mb-1.5 block text-xs font-medium">
                Payment Category *
              </label>
              <select
                id="pay-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as typeof category)}
                className="glass-input h-10 w-full px-3 text-sm"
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
              <label htmlFor="pay-amt" className="mb-1.5 block text-xs font-medium">
                Amount Received (₹) *
              </label>
              <input
                id="pay-amt"
                inputMode="decimal"
                value={amountRupees}
                onChange={(e) => {
                  setAmountRupees(e.target.value);
                  if (payErrors.amountRupees)
                    setPayErrors((p) => ({ ...p, amountRupees: "" }));
                }}
                className={`glass-input h-10 w-full px-3 text-sm tabular-nums ${
                  payErrors.amountRupees ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={payErrors.amountRupees} />
            </div>
            <div>
              <label htmlFor="pay-date" className="mb-1.5 block text-xs font-medium">
                Payment Date *
              </label>
              <input
                id="pay-date"
                type="date"
                value={paymentDate}
                onChange={(e) => {
                  setPaymentDate(e.target.value);
                  if (payErrors.paymentDate)
                    setPayErrors((p) => ({ ...p, paymentDate: "" }));
                }}
                className={`glass-input h-10 w-full px-3 text-sm ${
                  payErrors.paymentDate ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={payErrors.paymentDate} />
            </div>
            <div>
              <label htmlFor="pay-method" className="mb-1.5 block text-xs font-medium">
                Method *
              </label>
              <select
                id="pay-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                className="glass-input h-10 w-full px-3 text-sm"
              >
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="pay-ref" className="mb-1.5 block text-xs font-medium">
              Transaction Reference / UTR
            </label>
            <input
              id="pay-ref"
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              placeholder="External UPI/NEFT ref (manual recording)"
              className="glass-input h-10 w-full px-3 text-sm"
            />
          </div>

          {/* Live Allocation Summary */}
          <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-4 text-xs space-y-2">
            <div className="flex items-center justify-between font-semibold">
              <span>Open Charges Preview</span>
              <span className="tabular-nums">
                Total Open: <MoneyText paise={openTotalForSelected} />
              </span>
            </div>
            {openChargesForSelected.length === 0 ? (
              <p className="text-[var(--text-secondary)]">
                No unpaid charges currently open. Eligible operating payment becomes unapplied advance credit.
              </p>
            ) : (
              <ul className="space-y-1">
                {openChargesForSelected.slice(0, 4).map((c: any) => (
                  <li key={c.id} className="flex justify-between">
                    <span className="truncate pr-2 text-[var(--text-secondary)]">
                      {c.description}
                    </span>
                    <MoneyText paise={c.outstandingPaise} className="font-medium shrink-0" />
                  </li>
                ))}
              </ul>
            )}
            {category !== "SECURITY_DEPOSIT" && excessOrCreditPaise > 0 && (
              <div className="flex justify-between border-t border-[var(--glass-border)] pt-2 font-medium text-[var(--accent-ink)]">
                <span>Estimated Advance Credit</span>
                <MoneyText paise={excessOrCreditPaise} />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="pay-notes" className="mb-1.5 block text-xs font-medium">
              Notes
            </label>
            <input
              id="pay-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="glass-input h-10 w-full px-3 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPayOpen(false)}
              className="glass-button-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !tenancyId}
              className="glass-button-primary px-4 py-2 text-sm font-semibold"
            >
              {submitting ? "Saving..." : "Confirm Payment"}
            </button>
          </div>
        </form>
      </SideDrawer>

      {/* Reversal Modal */}
      <ModalDialog
        open={Boolean(reverseTarget)}
        onClose={() => {
          setReverseTarget(null);
          setReverseError("");
        }}
        title="Reverse Payment (Owner Only)"
        subtitle="Preserves original payment record and restores open charge balances"
      >
        <form noValidate onSubmit={handleRequestReverse} className="space-y-4">
          <p className="text-xs text-[var(--text-secondary)]">
            Reversing{" "}
            <MoneyText
              paise={reverseTarget?.amountPaise || 0}
              className="font-semibold text-[var(--text-primary)]"
            />{" "}
            from {reverseTarget?.tenantName}.
          </p>
          <div>
            <label htmlFor="rev-reason" className="mb-1.5 block text-xs font-medium">
              Reason for Reversal *
            </label>
            <input
              id="rev-reason"
              value={reverseReason}
              onChange={(e) => {
                setReverseReason(e.target.value);
                if (reverseError) setReverseError("");
              }}
              placeholder="e.g. Duplicate UPI entry"
              className={`glass-input h-10 w-full px-3 text-sm ${
                reverseError ? "!border-[#B81D1D]" : ""
              }`}
            />
            <InlineFieldError message={reverseError} />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReverseTarget(null)}
              className="glass-button-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="glass-button-danger px-4 py-2 text-sm font-semibold"
            >
              Review Reversal
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={confirmReverseOpen}
        onClose={() => setConfirmReverseOpen(false)}
        onConfirm={() => void executeReversePayment()}
        loading={submitting}
        title="Confirm Financial Reversal"
        message={`Reverse ${formatINR(reverseTarget?.amountPaise || 0)} recorded for ${
          reverseTarget?.tenantName || "resident"
        }?`}
        consequences={[
          "Original payment entry remains visible (struck-through) for full audit traceability.",
          "Allocated rent/electricity charges reopen immediately as pending.",
          "Issued receipt number is marked reversed.",
        ]}
        confirmLabel="Confirm Reversal"
        destructive
      />
    </div>
  );
}

export default function RentPaymentsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-[var(--text-secondary)]">
          Loading rent &amp; payments...
        </div>
      }
    >
      <RentPaymentsInner />
    </Suspense>
  );
}
