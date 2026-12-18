"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Info, Plus, Wallet } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  EmptyState,
  GlassCard,
  MetricCard,
  MoneyText,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
} from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { InlineFieldError, notify } from "@/components/ui/feedback";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { rupeesToPaise } from "@/lib/money/paise";
import { fromCaughtError, readApiResponse } from "@/lib/errors/client-errors";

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
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [createOpen, setCreateOpen] = useState(params.get("action") === "new");

  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("CLEANING");
  const [amountRupees, setAmountRupees] = useState("");
  const [expenseDate, setExpenseDate] = useState(todayIST());
  const [vendor, setVendor] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<
    "UPI" | "CASH" | "BANK_TRANSFER" | "OTHER"
  >("UPI");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function loadExpenses() {
    try {
      const qs = new URLSearchParams();
      if (filterCat) qs.set("category", filterCat);
      if (dateFrom) qs.set("from", dateFrom);
      if (dateTo) qs.set("to", dateTo);
      const queryStr = qs.toString() ? `?${qs.toString()}` : "";
      const res = await fetch(`/api/expenses${queryStr}`, { cache: "no-store" });
      const parsed = await readApiResponse<{ expenses: any[] }>(
        res,
        "Unable to load property expenses."
      );
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      setExpenses(parsed.data.expenses || []);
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
      if (active) void loadExpenses();
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterCat, dateFrom, dateTo]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const num = Number(amountRupees);
    if (!amountRupees.trim() || !Number.isFinite(num) || num <= 0) {
      errs.amountRupees = "Enter a valid positive expense amount in ₹.";
    }
    if (!expenseDate) {
      errs.expenseDate = "Select the expense date.";
    }
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    setErrors({});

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
      const parsed = await readApiResponse(res, "Unable to save property expense.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success("Expense recorded", `${category.replace(/_/g, " ")} added to ledger.`);
      setCreateOpen(false);
      setAmountRupees("");
      setVendor("");
      setNotes("");
      await loadExpenses();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  const totalPaise = expenses.reduce((s, e) => s + e.amountPaise, 0);

  const categoryChart = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      map.set(e.category, (map.get(e.category) || 0) + e.amountPaise / 100);
    }
    return [...map.entries()].map(([cat, amount]) => ({
      category: cat.replace(/_/g, " "),
      amount,
    }));
  }, [expenses]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operating Outflows"
        title="Property Expenses"
        subtitle="Track actual property operating expenses separately from refundable security deposit refunds."
        actions={
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Record Expense
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <MetricCard
          label="Total Shown Expenses"
          value={<MoneyText paise={totalPaise} />}
          tone="warning"
          subtext={`${expenses.length} recorded voucher(s)`}
        />
        <MetricCard
          label="Top Category"
          value={
            categoryChart.length > 0
              ? [...categoryChart].sort((a, b) => b.amount - a.amount)[0]!.category
              : "—"
          }
          tone="brand"
          subtext="Highest spend area in view"
        />
        <MetricCard
          label="Accounting Separation"
          value="Operating Only"
          tone="success"
          subtext="Deposit refunds excluded automatically"
        />
      </div>

      {/* Category Breakdown Chart (rendered only when real expense data exists) */}
      {categoryChart.length > 0 && (
        <GlassCard>
          <SectionHeader
            title="Expense Category Breakdown (₹)"
            subtitle="Based on filtered operating expenses"
          />
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" vertical={false} />
                <XAxis dataKey="category" tick={{ fontSize: 10, fill: "var(--text-secondary)" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "var(--text-secondary)" }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--bg-card)",
                    borderColor: "var(--glass-border)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="amount" name="Amount (₹)" fill="#1F1A71" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      )}

      {/* Filter Bar */}
      <GlassCard className="flex flex-wrap items-end justify-between gap-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="exp-filter" className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
              Category
            </label>
            <select
              id="exp-filter"
              value={filterCat}
              onChange={(e) => setFilterCat(e.target.value)}
              className="glass-input h-9 px-3 text-xs font-medium"
            >
              <option value="">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="exp-from" className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
              From Date
            </label>
            <input
              id="exp-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="glass-input h-9 px-2.5 text-xs"
            />
          </div>
          <div>
            <label htmlFor="exp-to" className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
              To Date
            </label>
            <input
              id="exp-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="glass-input h-9 px-2.5 text-xs"
            />
          </div>
        </div>
        {(filterCat || dateFrom || dateTo) && (
          <button
            type="button"
            onClick={() => {
              setFilterCat("");
              setDateFrom("");
              setDateTo("");
            }}
            className="glass-button-secondary px-3 py-1.5 text-xs"
          >
            Reset Filters
          </button>
        )}
      </GlassCard>

      {loading ? (
        <SkeletonBlock className="h-64" />
      ) : expenses.length === 0 ? (
        <EmptyState
          icon={<Wallet className="h-6 w-6" aria-hidden="true" />}
          title="No expenses recorded"
          description="Log property maintenance, cleaning, internet, water, or electricity provider bills here."
          action={
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="glass-button-primary px-4 py-2 text-xs font-semibold"
            >
              Record First Expense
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
                  <th scope="col" className="px-4 py-3 font-medium">Category</th>
                  <th scope="col" className="px-4 py-3 font-medium">Vendor &amp; Notes</th>
                  <th scope="col" className="px-4 py-3 font-medium">Method</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--glass-border)]">
                {expenses.map((e) => (
                  <tr key={e.id} className="hover:bg-[var(--bg-elevated)]/40">
                    <td className="px-4 py-3 text-xs tabular-nums">
                      {formatIndianDate(e.expenseDate)}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      {e.category.replace(/_/g, " ")}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {e.vendor || "—"} {e.notes ? `· ${e.notes}` : ""}
                    </td>
                    <td className="px-4 py-3 text-xs">{e.paymentMethod}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      <MoneyText paise={e.amountPaise} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Record Property Expense"
      >
        <form noValidate onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as typeof category)}
                className="glass-input h-10 w-full px-3 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Amount (₹) *</label>
              <input
                inputMode="decimal"
                value={amountRupees}
                onChange={(e) => {
                  setAmountRupees(e.target.value);
                  if (errors.amountRupees)
                    setErrors((p) => ({ ...p, amountRupees: "" }));
                }}
                className={`glass-input h-10 w-full px-3 text-sm tabular-nums ${
                  errors.amountRupees ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={errors.amountRupees} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Expense Date *</label>
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => {
                  setExpenseDate(e.target.value);
                  if (errors.expenseDate)
                    setErrors((p) => ({ ...p, expenseDate: "" }));
                }}
                className={`glass-input h-10 w-full px-3 text-sm ${
                  errors.expenseDate ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={errors.expenseDate} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Payment Method *</label>
              <select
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
            <label className="mb-1 block text-xs font-medium">Vendor / Payee</label>
            <input
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              className="glass-input h-10 w-full px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="glass-input w-full p-3 text-sm"
            />
          </div>
          <div className="flex items-start gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-2.5 text-[11px] text-[var(--text-secondary)]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-ink)]" aria-hidden="true" />
            <span>
              Vendor invoice image uploads are not yet supported at property level (document vault schema binds uploads to individual tenant records).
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
              disabled={submitting}
              className="glass-button-primary px-4 py-2 text-sm font-semibold"
            >
              Save Expense
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

export default function ExpensesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-[var(--text-secondary)]">
          Loading expenses...
        </div>
      }
    >
      <ExpensesInner />
    </Suspense>
  );
}
