"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Info, Plus, RotateCcw, Zap } from "lucide-react";
import {
  EmptyState,
  GlassCard,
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
import {
  FormErrorSummary,
  InlineFieldError,
  notify,
} from "@/components/ui/feedback";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { formatINR, rupeesToPaise } from "@/lib/money/paise";
import { fromCaughtError, readApiResponse } from "@/lib/errors/client-errors";

function ElectricityInner() {
  const params = useSearchParams();
  const [bills, setBills] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // New bill modal
  const [createOpen, setCreateOpen] = useState(params.get("action") === "new");
  const [billNumber, setBillNumber] = useState("");
  const [periodStart, setPeriodStart] = useState(todayIST().slice(0, 8) + "01");
  const [periodEnd, setPeriodEnd] = useState(todayIST());
  const [issueDate, setIssueDate] = useState(todayIST());
  const [dueDate, setDueDate] = useState(todayIST());
  const [totalRupees, setTotalRupees] = useState("1600");
  const [unitsConsumed, setUnitsConsumed] = useState("");
  const [notes, setNotes] = useState("");
  const [preview, setPreview] = useState<any>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [ownerReason, setOwnerReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Provider paid modal
  const [providerTarget, setProviderTarget] = useState<any>(null);
  const [providerPaidDate, setProviderPaidDate] = useState(todayIST());
  const [providerMethod, setProviderMethod] = useState<
    "UPI" | "CASH" | "BANK_TRANSFER" | "OTHER"
  >("UPI");
  const [providerRef, setProviderRef] = useState("");

  // Dialogs & Inline validation
  const [billErrors, setBillErrors] = useState<Record<string, string>>({});
  const [providerErrors, setProviderErrors] = useState<Record<string, string>>({});
  const [confirmAllocateOpen, setConfirmAllocateOpen] = useState(false);
  const [reverseTargetId, setReverseTargetId] = useState<string | null>(null);
  const billFormRef = useRef<HTMLFormElement>(null);

  async function loadBills() {
    try {
      const res = await fetch("/api/electricity", { cache: "no-store" });
      const parsed = await readApiResponse<{ bills: any[] }>(
        res,
        "Unable to load electricity bills."
      );
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      setBills(parsed.data.bills || []);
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
      if (active) void loadBills();
    });
    return () => {
      active = false;
    };
  }, []);

  function validateBillInputs(): Record<string, string> {
    const errs: Record<string, string> = {};
    const rupeesNum = Number(totalRupees);
    if (!totalRupees.trim() || !Number.isFinite(rupeesNum) || rupeesNum <= 0) {
      errs.totalRupees = "Enter a valid positive electricity bill amount in ₹.";
    }
    if (!periodStart) errs.periodStart = "Select the billing period start date.";
    if (!periodEnd) errs.periodEnd = "Select the billing period end date.";
    if (periodStart && periodEnd && periodEnd < periodStart) {
      errs.periodEnd = "Period end date cannot be earlier than period start date.";
    }
    if (!issueDate) errs.issueDate = "Select the bill issue date.";
    if (!dueDate) errs.dueDate = "Select the tenant payment due date.";
    return errs;
  }

  async function handlePreview(customIds?: string[]) {
    const errs = validateBillInputs();
    if (Object.keys(errs).length > 0) {
      setBillErrors(errs);
      const firstKey = Object.keys(errs)[0];
      if (firstKey) {
        billFormRef.current?.querySelector<HTMLElement>(`[data-field="${firstKey}"]`)?.focus();
      }
      return;
    }
    setBillErrors({});

    try {
      const res = await fetch("/api/electricity/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodStart,
          periodEnd,
          totalAmountPaise: rupeesToPaise(totalRupees),
          ...(customIds ? { eligibleTenancyIds: customIds } : {}),
        }),
      });
      const parsed = await readApiResponse<any>(
        res,
        "Could not compute electricity share preview."
      );
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      setPreview(parsed.data);
      if (!customIds) {
        setSelectedIds(parsed.data.defaultEligibleIds || []);
      }
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    }
  }

  function handleRequestConfirmBill(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateBillInputs();
    if (Object.keys(errs).length > 0) {
      setBillErrors(errs);
      return;
    }
    if (!preview || !preview.shares || preview.shares.length === 0) {
      notify.warning(
        "Preview split required",
        "Run Preview Eligible Tenants first so you can review each resident's equal share."
      );
      return;
    }
    setConfirmAllocateOpen(true);
  }

  async function executeAllocateBill() {
    setSubmitting(true);
    try {
      const res = await fetch("/api/electricity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          billNumber: billNumber || null,
          periodStart,
          periodEnd,
          issueDate,
          dueDate,
          totalAmountPaise: rupeesToPaise(totalRupees),
          unitsConsumed: unitsConsumed ? Number(unitsConsumed) : null,
          notes: notes || null,
          eligibleTenancyIds: selectedIds.length > 0 ? selectedIds : undefined,
          ownerAdjustmentReason: ownerReason || null,
        }),
      });
      const parsed = await readApiResponse(res, "Unable to allocate electricity bill.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        "Electricity charges generated",
        `Allocated equally across ${selectedIds.length} eligible resident(s).`
      );
      setConfirmAllocateOpen(false);
      setCreateOpen(false);
      setPreview(null);
      await loadBills();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkProviderPaid(e: React.FormEvent) {
    e.preventDefault();
    if (!providerTarget) return;
    if (!providerPaidDate) {
      setProviderErrors({ providerPaidDate: "Select the date paid to MSEDCL." });
      return;
    }
    setProviderErrors({});
    setSubmitting(true);
    try {
      const res = await fetch(`/api/electricity/${providerTarget.id}/provider-paid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paidDate: providerPaidDate,
          paymentMethod: providerMethod,
          transactionRef: providerRef || null,
          recordExpenseEntry: true,
        }),
      });
      const parsed = await readApiResponse(res, "Unable to record provider payment.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        "Provider payment recorded",
        "MSEDCL outflow logged separately under property expenses."
      );
      setProviderTarget(null);
      await loadBills();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function executeReverseBill(billId: string, reason: string) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/electricity/${billId}/reverse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const parsed = await readApiResponse(res, "Unable to reverse electricity bill.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        "Electricity bill reversed",
        "Original bill preserved for audit; unallocated tenant charges reversed."
      );
      setReverseTargetId(null);
      await loadBills();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  const totals = useMemo(() => {
    const active = bills.filter((b) => b.status !== "REVERSED");
    const billed = active.reduce((s, b) => s + b.totalAmountPaise, 0);
    const recovered = active.reduce((s, b) => s + b.collectedPaise, 0);
    const pending = Math.max(0, billed - recovered);
    return { billed, recovered, pending, latest: active[0] || null };
  }, [bills]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Equal-Split Utility Allocation"
        title="Electricity Bills"
        subtitle="Actual utility bills divided equally across eligible overlapping tenancies — vacant cots excluded and zero day-based proration."
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Enter Electricity Bill
          </button>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <MetricCard
          label="Total Billed Electricity"
          value={<MoneyText paise={totals.billed} />}
          tone="brand"
          subtext={`${bills.filter((b) => b.status !== "REVERSED").length} active bill(s)`}
        />
        <MetricCard
          label="Recovered from Tenants"
          value={<MoneyText paise={totals.recovered} />}
          tone="success"
          subtext="Cash allocated to electricity"
        />
        <MetricCard
          label="Pending Recovery"
          value={<MoneyText paise={totals.pending} />}
          tone={totals.pending > 0 ? "warning" : "neutral"}
          subtext="Outstanding tenant shares"
        />
        <MetricCard
          label="Latest Bill"
          value={
            totals.latest ? (
              <MoneyText paise={totals.latest.totalAmountPaise} />
            ) : (
              "—"
            )
          }
          subtext={
            totals.latest
              ? formatIndianDate(totals.latest.periodEnd)
              : "No bills entered yet"
          }
        />
      </div>

      {loading ? (
        <SkeletonBlock className="h-60" />
      ) : bills.length === 0 ? (
        <EmptyState
          icon={<Zap className="h-6 w-6" aria-hidden="true" />}
          title="No electricity bills yet"
          description="Enter an actual electricity bill to preview eligible overlapping tenants, inspect equal rounding distribution, and issue tenant shares."
          action={
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="glass-button-primary px-4 py-2 text-xs font-semibold"
            >
              Enter First Bill
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {bills.map((bill) => (
            <GlassCard key={bill.id} className="p-5">
              <div className="flex flex-col gap-3 border-b border-[var(--glass-border)] pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold">
                      {bill.billNumber ? `Bill #${bill.billNumber}` : "Electricity Bill"} ·{" "}
                      {formatIndianDate(bill.periodStart)} to{" "}
                      {formatIndianDate(bill.periodEnd)}
                    </h2>
                    <StatusBadge
                      label={bill.status.replace(/_/g, " ")}
                      variant={statusToVariant(bill.status)}
                    />
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Total:{" "}
                    <MoneyText
                      paise={bill.totalAmountPaise}
                      className="font-semibold text-[var(--text-primary)]"
                    />{" "}
                    · Collected:{" "}
                    <MoneyText
                      paise={bill.collectedPaise}
                      className="font-semibold text-[var(--success-ink)]"
                    />{" "}
                    · Due: {formatIndianDate(bill.dueDate)}
                    {bill.unitsConsumed ? ` · ${bill.unitsConsumed} units` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {bill.providerPaid ? (
                    <StatusBadge
                      label={`Provider Paid (${formatIndianDate(bill.providerPaidDate)})`}
                      variant="success"
                    />
                  ) : (
                    bill.status !== "REVERSED" && (
                      <button
                        type="button"
                        onClick={() => setProviderTarget(bill)}
                        className="glass-button-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success-ink)]" aria-hidden="true" />
                        Mark Provider Paid
                      </button>
                    )
                  )}
                  {bill.status !== "REVERSED" && (
                    <button
                      type="button"
                      onClick={() => setReverseTargetId(bill.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#B81D1D]/30 px-3 py-1.5 text-xs font-medium text-[var(--danger-ink)] hover:bg-[#B81D1D]/10"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      Reverse
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {bill.allocations.map((a: any) => (
                  <div
                    key={a.id}
                    className="rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-xs"
                  >
                    <div className="flex justify-between font-semibold">
                      <span>
                        {a.tenantName} ({a.bedCode})
                      </span>
                      <MoneyText paise={a.amountPaise} />
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      Paid <MoneyText paise={a.paidPaise} /> · Due{" "}
                      <MoneyText paise={a.outstandingPaise} />
                    </p>
                  </div>
                ))}
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      {/* New Bill Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Enter & Allocate Electricity Bill"
        subtitle="Equal division across eligible tenants with deterministic paise remainder distribution"
        maxWidthClass="w-full max-w-2xl"
      >
        <form
          ref={billFormRef}
          noValidate
          onSubmit={handleRequestConfirmBill}
          className="space-y-4"
        >
          <FormErrorSummary
            errors={Object.entries(billErrors).map(([field, message]) => ({
              field,
              label: field,
              message,
            }))}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="el-num" className="mb-1 block text-xs font-medium">
                Bill Number (optional)
              </label>
              <input
                id="el-num"
                value={billNumber}
                onChange={(e) => setBillNumber(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="el-amt" className="mb-1 block text-xs font-medium">
                Total Actual Bill (₹) *
              </label>
              <input
                id="el-amt"
                data-field="totalRupees"
                inputMode="decimal"
                value={totalRupees}
                onChange={(e) => {
                  setTotalRupees(e.target.value);
                  if (billErrors.totalRupees)
                    setBillErrors((p) => ({ ...p, totalRupees: "" }));
                }}
                className={`glass-input h-10 w-full px-3 text-sm tabular-nums ${
                  billErrors.totalRupees ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={billErrors.totalRupees} />
            </div>
            <div>
              <label htmlFor="el-pstart" className="mb-1 block text-xs font-medium">
                Period Start *
              </label>
              <input
                id="el-pstart"
                data-field="periodStart"
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                className={`glass-input h-10 w-full px-3 text-sm ${
                  billErrors.periodStart ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={billErrors.periodStart} />
            </div>
            <div>
              <label htmlFor="el-pend" className="mb-1 block text-xs font-medium">
                Period End *
              </label>
              <input
                id="el-pend"
                data-field="periodEnd"
                type="date"
                value={periodEnd}
                onChange={(e) => {
                  setPeriodEnd(e.target.value);
                  if (billErrors.periodEnd)
                    setBillErrors((p) => ({ ...p, periodEnd: "" }));
                }}
                className={`glass-input h-10 w-full px-3 text-sm ${
                  billErrors.periodEnd ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={billErrors.periodEnd} />
            </div>
            <div>
              <label htmlFor="el-issue" className="mb-1 block text-xs font-medium">
                Bill Issue Date *
              </label>
              <input
                id="el-issue"
                data-field="issueDate"
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              />
              <InlineFieldError message={billErrors.issueDate} />
            </div>
            <div>
              <label htmlFor="el-due" className="mb-1 block text-xs font-medium">
                Payment Due Date *
              </label>
              <input
                id="el-due"
                data-field="dueDate"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              />
              <InlineFieldError message={billErrors.dueDate} />
            </div>
            <div>
              <label htmlFor="el-units" className="mb-1 block text-xs font-medium">
                Units Consumed
              </label>
              <input
                id="el-units"
                inputMode="numeric"
                value={unitsConsumed}
                onChange={(e) => setUnitsConsumed(e.target.value.replace(/\D/g, ""))}
                className="glass-input h-10 w-full px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="el-notes" className="mb-1 block text-xs font-medium">
                Notes
              </label>
              <input
                id="el-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => handlePreview()}
            className="glass-button-secondary px-4 py-2 text-xs font-semibold"
          >
            Preview Eligible Tenants &amp; Equal Split
          </button>

          {preview && (
            <div className="space-y-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-4 text-xs">
              <p className="font-semibold">
                Eligible Tenants ({preview.shares.length}) · Exact Sum Verified
              </p>
              <div className="space-y-1.5">
                {preview.candidates.map((c: any) => {
                  const checked = selectedIds.includes(c.tenancyId);
                  const share = preview.shares.find((s: any) => s.tenancyId === c.tenancyId);
                  return (
                    <label
                      key={c.tenancyId}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-[var(--bg-elevated)]/60"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...selectedIds, c.tenancyId]
                              : selectedIds.filter((id) => id !== c.tenancyId);
                            setSelectedIds(next);
                            if (next.length > 0) void handlePreview(next);
                          }}
                        />
                        {c.tenantName} ({c.bedCode} · {c.status})
                      </span>
                      <span className="font-semibold tabular-nums">
                        {share ? <MoneyText paise={share.amountPaise} /> : "Excluded"}
                      </span>
                    </label>
                  );
                })}
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium">
                  Owner Eligibility Adjustment Note (if modified)
                </label>
                <input
                  value={ownerReason}
                  onChange={(e) => setOwnerReason(e.target.value)}
                  className="glass-input h-9 w-full px-3 text-xs"
                />
              </div>
            </div>
          )}

          <div className="flex items-start gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-2.5 text-[11px] text-[var(--text-secondary)]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-ink)]" aria-hidden="true" />
            <span>
              MSEDCL bill attachments are not yet stored at property level (document storage schema binds uploads to tenant records). Enter the official MSEDCL bill number above for traceability.
            </span>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="glass-button-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !preview || preview.shares.length === 0}
              className="glass-button-primary px-4 py-2 text-sm font-semibold"
            >
              {submitting ? "Allocating..." : "Confirm & Generate Tenant Charges"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Provider Paid Modal */}
      <ModalDialog
        open={Boolean(providerTarget)}
        onClose={() => setProviderTarget(null)}
        title="Record Payment to Electricity Provider"
        subtitle="Tracks property outflow separately from tenant collections"
      >
        <form noValidate onSubmit={handleMarkProviderPaid} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Paid Date *</label>
              <input
                type="date"
                value={providerPaidDate}
                onChange={(e) => {
                  setProviderPaidDate(e.target.value);
                  if (providerErrors.providerPaidDate) setProviderErrors({});
                }}
                className={`glass-input h-10 w-full px-3 text-sm ${
                  providerErrors.providerPaidDate ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={providerErrors.providerPaidDate} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Method</label>
              <select
                value={providerMethod}
                onChange={(e) => setProviderMethod(e.target.value as typeof providerMethod)}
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
              value={providerRef}
              onChange={(e) => setProviderRef(e.target.value)}
              className="glass-input h-10 w-full px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setProviderTarget(null)}
              className="glass-button-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="glass-button-primary px-4 py-2 text-sm font-semibold"
            >
              {submitting ? "Saving..." : "Confirm & Log Expense"}
            </button>
          </div>
        </form>
      </ModalDialog>
      <ConfirmDialog
        open={confirmAllocateOpen}
        onClose={() => setConfirmAllocateOpen(false)}
        onConfirm={() => void executeAllocateBill()}
        loading={submitting}
        title="Confirm Electricity Bill Allocation"
        message={`Generate individual electricity charges totaling ${formatINR(
          rupeesToPaise(totalRupees || "0")
        )} across ${preview?.shares?.length ?? 0} eligible resident(s)?`}
        consequences={[
          `Billing period: ${formatIndianDate(periodStart)} to ${formatIndianDate(periodEnd)}.`,
          "Once confirmed, allocations remain historically fixed even if cots change later.",
        ]}
        confirmLabel="Generate Tenant Charges"
      />

      <ReasonPromptDialog
        open={Boolean(reverseTargetId)}
        onClose={() => setReverseTargetId(null)}
        onSubmit={(reason) => {
          if (reverseTargetId) void executeReverseBill(reverseTargetId, reason);
        }}
        title="Reverse Electricity Bill (Owner Only)"
        subtitle="Creates a reversal audit entry without erasing historical ledger data"
        fieldLabel="Reason for Reversal"
        placeholder="e.g. Entered wrong MSEDCL bill total; creating corrected entry"
        confirmLabel="Reverse Bill"
        destructive
        loading={submitting}
      />
    </div>
  );
}

export default function ElectricityPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-[var(--text-secondary)]">
          Loading electricity bills...
        </div>
      }
    >
      <ElectricityInner />
    </Suspense>
  );
}
