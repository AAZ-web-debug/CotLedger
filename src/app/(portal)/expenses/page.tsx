"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, Wallet } from "lucide-react";
import {
  Card,
  EmptyState,
  MoneyText,
  PageHeader,
  SkeletonBlock,
} from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { rupeesToPaise } from "@/lib/money/paise";
import { toast } from "sonner";

const CATEGORIES = [
  "ELECTRICITY_PROVIDER",
  "CLEANING",
  "PLUMBING",
  "ELECTRICAL_REPAIR",
  "FURNITURE",
  "MATTRESS_REPLACEMENT",
  "SOCIETY_MAINTENANCE",
  "PROPERTY_REPAIRS",
  "INTERNET",
  "WATER",
  "OTHER",
] as const;

function ExpensesInner() {
  const params = useSearchParams();
  const [expenses, setExpenses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterCat, setFilterCat] = useState("");
  const [createOpen, setCreateOpen] = useState(params.get("action") === "new");

  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("CLEANING");
  const [amountRupees, setAmountRupees] = useState("");
  const [expenseDate, setExpenseDate] = useState(todayIST());
  const [vendor, setVendor] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"UPI" | "CASH" | "BANK_TRANSFER" | "OTHER">("UPI");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function loadExpenses() {
    try {
      const qs = filterCat ? `?category=${filterCat}` : "";
      const res = await fetch(`/api/expenses${qs}`);
      const json = await res.json();
      setExpenses(json.expenses || []);
    } catch {
      toast.error("Failed to load expenses");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadExpenses();
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterCat]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          amountPaise: rupeesToPaise(amountRupees),
          expenseDate,
          vendor: vendor || null,
          paymentMethod,
          notes: notes || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success("Expense recorded");
      setCreateOpen(false);
      setAmountRupees("");
      setVendor("");
      setNotes("");
      loadExpenses();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save expense");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Property Expenses"
        subtitle="Track operational property expenses separately from refundable deposit repayments"
        actions={
          <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Record Expense
          </button>
        }
      />

      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="exp-filter" className="text-xs font-medium">Category Filter:</label>
          <select id="exp-filter" value={filterCat} onChange={(e) => setFilterCat(e.target.value)} className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs">
            <option value="">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c.replace(/_/g, " ")}</option>
            ))}
          </select>
        </div>
        <div className="text-xs">
          Total Shown:{" "}
          <strong className="text-sm">
            <MoneyText paise={expenses.reduce((s, e) => s + e.amountPaise, 0)} />
          </strong>
        </div>
      </Card>

      {loading ? (
        <SkeletonBlock className="h-64" />
      ) : expenses.length === 0 ? (
        <EmptyState
          icon={<Wallet className="h-6 w-6" />}
          title="No expenses recorded"
          description="Record property maintenance, cleaning, internet, water, or electricity provider bills."
          action={
            <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary px-4 py-2 text-xs font-semibold">Record First Expense</button>
          }
        />
      ) : (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-xs text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Date</th>
                  <th scope="col" className="px-4 py-3 font-medium">Category</th>
                  <th scope="col" className="px-4 py-3 font-medium">Vendor &amp; Notes</th>
                  <th scope="col" className="px-4 py-3 font-medium">Method</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3 text-xs">{formatIndianDate(e.expenseDate)}</td>
                    <td className="px-4 py-3 text-xs font-semibold">{e.category.replace(/_/g, " ")}</td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">{e.vendor || "—"} {e.notes ? `• ${e.notes}` : ""}</td>
                    <td className="px-4 py-3 text-xs">{e.paymentMethod}</td>
                    <td className="px-4 py-3 text-right font-semibold"><MoneyText paise={e.amountPaise} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <ModalDialog open={createOpen} onClose={() => setCreateOpen(false)} title="Record Property Expense">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Category *</label>
              <select value={category} onChange={(e) => setCategory(e.target.value as typeof category)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
                {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Amount (₹) *</label>
              <input required inputMode="decimal" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm tabular-nums" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Expense Date *</label>
              <input type="date" required value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Payment Method *</label>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Vendor / Payee</label>
            <input value={vendor} onChange={(e) => setVendor(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Notes</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary px-4 py-2 text-sm font-semibold">Save Expense</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

export default function ExpensesPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[var(--text-secondary)]">Loading expenses...</div>}>
      <ExpensesInner />
    </Suspense>
  );
}
