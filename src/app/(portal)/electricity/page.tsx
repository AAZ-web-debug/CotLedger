"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Plus, RotateCcw, Zap } from "lucide-react";
import {
  Card,
  EmptyState,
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
  const [providerMethod, setProviderMethod] = useState<"UPI" | "CASH" | "BANK_TRANSFER" | "OTHER">("UPI");
  const [providerRef, setProviderRef] = useState("");

  async function loadBills() {
    try {
      const res = await fetch("/api/electricity");
      const json = await res.json();
      setBills(json.bills || []);
    } catch {
      toast.error("Failed to load electricity bills");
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

  async function handlePreview(customIds?: string[]) {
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
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setPreview(json);
      if (!customIds) {
        setSelectedIds(json.defaultEligibleIds || []);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Preview failed");
    }
  }

  async function handleConfirmBill(e: React.FormEvent) {
    e.preventDefault();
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
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success("Electricity bill allocated equally among eligible tenants");
      setCreateOpen(false);
      setPreview(null);
      loadBills();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to allocate bill");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkProviderPaid(e: React.FormEvent) {
    e.preventDefault();
    if (!providerTarget) return;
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
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success("Provider payment recorded & logged as property expense");
      setProviderTarget(null);
      loadBills();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReverseBill(billId: string) {
    const reason = window.prompt("Enter reason for reversing this electricity bill (Owner only):");
    if (!reason || reason.trim().length < 5) return;
    try {
      const res = await fetch(`/api/electricity/${billId}/reverse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success("Electricity bill reversed");
      loadBills();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reversal failed");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Electricity Bills"
        subtitle="Actual utility bill divided equally among eligible overlapping tenants — vacant cots excluded"
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Enter Electricity Bill
          </button>
        }
      />

      {loading ? (
        <SkeletonBlock className="h-60" />
      ) : bills.length === 0 ? (
        <EmptyState
          icon={<Zap className="h-6 w-6" />}
          title="No electricity bills yet"
          description="Enter an actual MSEDCL / electricity bill to preview equal tenant shares and generate charges."
          action={
            <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary px-4 py-2 text-xs font-semibold">
              Enter First Bill
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {bills.map((bill) => (
            <Card key={bill.id} className="p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--border-subtle)] pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold">
                      {bill.billNumber ? `Bill #${bill.billNumber}` : "Electricity Bill"} •{" "}
                      {formatIndianDate(bill.periodStart)} to {formatIndianDate(bill.periodEnd)}
                    </h2>
                    <StatusBadge label={bill.status.replace(/_/g, " ")} variant={statusToVariant(bill.status)} />
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Total: <MoneyText paise={bill.totalAmountPaise} className="font-semibold text-[var(--text-primary)]" /> •
                    Collected: <MoneyText paise={bill.collectedPaise} className="font-semibold text-emerald-600" /> •
                    Due: {formatIndianDate(bill.dueDate)}
                    {bill.unitsConsumed ? ` • ${bill.unitsConsumed} units` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {bill.providerPaid ? (
                    <StatusBadge label={`Provider Paid (${formatIndianDate(bill.providerPaidDate)})`} variant="success" />
                  ) : (
                    bill.status !== "REVERSED" && (
                      <button
                        type="button"
                        onClick={() => setProviderTarget(bill)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-elevated)]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        Mark Provider Paid
                      </button>
                    )
                  )}
                  {bill.status !== "REVERSED" && (
                    <button
                      type="button"
                      onClick={() => handleReverseBill(bill.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-red-500/30 px-3 py-1.5 text-xs font-medium text-red-600"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      Reverse
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {bill.allocations.map((a: any) => (
                  <div key={a.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-xs">
                    <div className="flex justify-between font-semibold">
                      <span>{a.tenantName} ({a.bedCode})</span>
                      <MoneyText paise={a.amountPaise} />
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      Paid <MoneyText paise={a.paidPaise} /> • Due <MoneyText paise={a.outstandingPaise} />
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* New Bill Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Enter & Allocate Electricity Bill"
        subtitle="Divides total actual bill equally with exact paise remainder distribution"
        maxWidthClass="w-full max-w-2xl"
      >
        <form onSubmit={handleConfirmBill} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="el-num" className="mb-1 block text-xs font-medium">Bill Number (optional)</label>
              <input id="el-num" value={billNumber} onChange={(e) => setBillNumber(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="el-amt" className="mb-1 block text-xs font-medium">Total Actual Bill (₹) *</label>
              <input id="el-amt" required inputMode="decimal" value={totalRupees} onChange={(e) => setTotalRupees(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm tabular-nums" />
            </div>
            <div>
              <label htmlFor="el-pstart" className="mb-1 block text-xs font-medium">Period Start *</label>
              <input id="el-pstart" type="date" required value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="el-pend" className="mb-1 block text-xs font-medium">Period End *</label>
              <input id="el-pend" type="date" required value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="el-issue" className="mb-1 block text-xs font-medium">Bill Issue Date *</label>
              <input id="el-issue" type="date" required value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="el-due" className="mb-1 block text-xs font-medium">Payment Due Date *</label>
              <input id="el-due" type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="el-units" className="mb-1 block text-xs font-medium">Units Consumed</label>
              <input id="el-units" inputMode="numeric" value={unitsConsumed} onChange={(e) => setUnitsConsumed(e.target.value.replace(/\D/g, ""))} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="el-notes" className="mb-1 block text-xs font-medium">Notes</label>
              <input id="el-notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => handlePreview()}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold hover:bg-[var(--bg-elevated)]/80"
          >
            Preview Eligible Tenants &amp; Equal Split
          </button>

          {preview && (
            <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-4 text-xs">
              <p className="font-semibold">
                Eligible Tenants ({preview.shares.length}) — Total Sum Verified
              </p>
              <div className="space-y-1.5">
                {preview.candidates.map((c: any) => {
                  const checked = selectedIds.includes(c.tenancyId);
                  const share = preview.shares.find((s: any) => s.tenancyId === c.tenancyId);
                  return (
                    <label key={c.tenancyId} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...selectedIds, c.tenancyId]
                              : selectedIds.filter((id) => id !== c.tenancyId);
                            setSelectedIds(next);
                            if (next.length > 0) handlePreview(next);
                          }}
                        />
                        {c.tenantName} ({c.bedCode} • {c.status})
                      </span>
                      <span className="font-semibold">
                        {share ? <MoneyText paise={share.amountPaise} /> : "Excluded"}
                      </span>
                    </label>
                  );
                })}
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium">Owner Eligibility Adjustment Note (if modified)</label>
                <input value={ownerReason} onChange={(e) => setOwnerReason(e.target.value)} className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs" />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={submitting || !preview || preview.shares.length === 0} className="btn-primary px-4 py-2 text-sm font-semibold">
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
        <form onSubmit={handleMarkProviderPaid} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Paid Date</label>
              <input type="date" required value={providerPaidDate} onChange={(e) => setProviderPaidDate(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Method</label>
              <select value={providerMethod} onChange={(e) => setProviderMethod(e.target.value as typeof providerMethod)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Transaction Reference</label>
            <input value={providerRef} onChange={(e) => setProviderRef(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setProviderTarget(null)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary px-4 py-2 text-sm font-semibold">
              {submitting ? "Saving..." : "Confirm & Log Expense"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

export default function ElectricityPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[var(--text-secondary)]">Loading electricity bills...</div>}>
      <ElectricityInner />
    </Suspense>
  );
}
