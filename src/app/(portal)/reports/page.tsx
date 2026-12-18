"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, FileBarChart } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  GlassCard,
  GlassTabs,
  MetricCard,
  MoneyText,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
} from "@/components/ui/primitives";
import { todayIST } from "@/lib/dates/calendar";
import { notify } from "@/components/ui/feedback";

export default function ReportsPage() {
  const [preset, setPreset] = useState("this_month");
  const [from, setFrom] = useState(todayIST().slice(0, 8) + "01");
  const [to, setTo] = useState(todayIST());
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  async function loadReports() {
    try {
      const qs =
        preset === "custom"
          ? `preset=custom&from=${from}&to=${to}`
          : `preset=${preset}`;
      const res = await fetch(`/api/reports?${qs}`);
      if (!res.ok) throw new Error();
      setData(await res.json());
    } catch {
      notify.error("Failed to load reports");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadReports();
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);

  const exportQuery =
    preset === "custom"
      ? `preset=custom&from=${from}&to=${to}`
      : `preset=${preset}`;

  const chartData = data
    ? [
        {
          statement: "Cash Basis",
          Revenue: data.cashBasisStatement.totalOperatingCashReceiptsPaise / 100,
          Expenses: data.cashBasisStatement.totalOperatingExpensesPaise / 100,
          Surplus: data.cashBasisStatement.cashOperatingSurplusPaise / 100,
        },
        {
          statement: "Accrual Basis",
          Revenue: data.accrualBasisStatement.totalAccruedOperatingRevenuePaise / 100,
          Expenses: data.accrualBasisStatement.totalOperatingExpensesPaise / 100,
          Surplus: data.accrualBasisStatement.accrualOperatingSurplusPaise / 100,
        },
      ]
    : [];

  const hasFinancialActivity = chartData.some(
    (d) => d.Revenue !== 0 || d.Expenses !== 0 || d.Surplus !== 0
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Financial Statements"
        title="Financial & Operational Reports"
        subtitle="Cash-basis collections, accrual-basis revenue, and balance-sheet security deposit liabilities separated cleanly."
        actions={
          <div ref={exportRef} className="relative">
            <button
              type="button"
              aria-expanded={exportOpen}
              onClick={() => setExportOpen((v) => !v)}
              className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export Statements
              <ChevronDown className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
            </button>

            {exportOpen && (
              <div className="glass-elevated absolute right-0 top-12 z-40 w-60 p-1.5 animate-cot-in">
                <a
                  href={`/api/reports/export?report=outstanding&format=xlsx&${exportQuery}`}
                  onClick={() => setExportOpen(false)}
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium hover:bg-[var(--accent-soft)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                  Outstanding Dues (XLSX)
                </a>
                <a
                  href={`/api/reports/export?report=outstanding&format=csv&${exportQuery}`}
                  onClick={() => setExportOpen(false)}
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium hover:bg-[var(--accent-soft)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                  Outstanding Dues (CSV)
                </a>
                <a
                  href={`/api/reports/export?report=payments&format=csv&${exportQuery}`}
                  onClick={() => setExportOpen(false)}
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium hover:bg-[var(--accent-soft)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                  Payments Ledger (CSV)
                </a>
                <a
                  href={`/api/reports/export?report=expenses&format=xlsx&${exportQuery}`}
                  onClick={() => setExportOpen(false)}
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium hover:bg-[var(--accent-soft)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                  Expenses Statement (XLSX)
                </a>
              </div>
            )}
          </div>
        }
      />

      {/* Period Selector */}
      <GlassCard className="flex flex-wrap items-end justify-between gap-3 p-4">
        <GlassTabs
          ariaLabel="Reporting period presets"
          value={preset}
          onChange={(p) => {
            if (p !== "custom") setLoading(true);
            setPreset(p);
          }}
          tabs={[
            { id: "this_month", label: "This Month" },
            { id: "prev_month", label: "Previous Month" },
            { id: "last_3_months", label: "Last 3 Months" },
            { id: "last_6_months", label: "Last 6 Months" },
            { id: "this_fy", label: "This FY (Apr–Mar)" },
            { id: "custom", label: "Custom Range" },
          ]}
        />

        {preset === "custom" && (
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium">From</label>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="glass-input h-9 px-2.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium">To</label>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="glass-input h-9 px-2.5 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={loadReports}
              className="glass-button-primary h-9 px-3.5 text-xs font-semibold"
            >
              Apply
            </button>
          </div>
        )}
      </GlassCard>

      {loading || !data ? (
        <SkeletonBlock className="h-64" />
      ) : (
        <div className="space-y-6">
          {/* High-Level KPI Summary */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Cash Operating Receipts"
              value={<MoneyText paise={data.cashBasisStatement.totalOperatingCashReceiptsPaise} />}
              tone="brand"
              subtext={`${data.range.from} to ${data.range.to}`}
            />
            <MetricCard
              label="Cash Operating Surplus"
              value={<MoneyText paise={data.cashBasisStatement.cashOperatingSurplusPaise} />}
              tone={data.cashBasisStatement.cashOperatingSurplusPaise >= 0 ? "success" : "danger"}
              subtext="Actual cash receipts minus expenses"
            />
            <MetricCard
              label="Accrued Operating Revenue"
              value={<MoneyText paise={data.accrualBasisStatement.totalAccruedOperatingRevenuePaise} />}
              tone="brand"
              subtext="Total rent & electricity billed"
            />
            <MetricCard
              label="Deposits Held Currently"
              value={<MoneyText paise={data.depositLiabilityReport.totalDepositsCurrentlyHeldPaise} />}
              tone="success"
              subtext="Separate balance-sheet liability"
            />
          </div>

          {/* Analytics Chart */}
          <GlassCard>
            <SectionHeader
              title="Cash Basis vs Accrual Comparison (₹)"
              subtitle="Operating performance excluding refundable tenant security deposits"
            />
            <div className="mt-4 h-64 w-full">
              {!hasFinancialActivity ? (
                <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--glass-bg-subtle)] px-6 text-center">
                  <FileBarChart className="mb-2 h-8 w-8 text-[var(--accent-ink)] opacity-75" aria-hidden="true" />
                  <p className="text-sm font-semibold">No financial movement in selected range</p>
                  <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
                    Select another period or record payments, charges, and expenses to visualize cash versus accrual performance.
                  </p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" vertical={false} />
                    <XAxis dataKey="statement" tick={{ fontSize: 12, fill: "var(--text-secondary)" }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: "var(--text-secondary)" }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--bg-card)",
                        borderColor: "var(--glass-border)",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Bar dataKey="Revenue" fill="#1F1A71" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Expenses" fill="#D97706" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Surplus" fill="#08704F" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </GlassCard>

          {/* 3 Authoritative Statements */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* Cash-Basis Statement */}
            <GlassCard className="space-y-4">
              <div>
                <h2 className="heading-section">1. Cash-Basis Operating Statement</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Actual cash receipts &amp; operating expenses ({data.range.from} to {data.range.to})
                </p>
              </div>
              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Rent Cash Collected</dt>
                  <dd className="font-semibold tabular-nums">
                    <MoneyText paise={data.cashBasisStatement.rentCollectedPaise} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Electricity Cash Recovered</dt>
                  <dd className="font-semibold tabular-nums">
                    <MoneyText paise={data.cashBasisStatement.electricityRecoveredPaise} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Other Charges Collected</dt>
                  <dd className="font-semibold tabular-nums">
                    <MoneyText paise={data.cashBasisStatement.otherChargesCollectedPaise} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Advance Credits Received</dt>
                  <dd className="font-semibold tabular-nums">
                    <MoneyText paise={data.cashBasisStatement.advanceCreditsReceivedPaise} />
                  </dd>
                </div>
                <div className="flex justify-between border-t border-[var(--glass-border)] pt-2">
                  <dt className="font-medium">Total Operating Cash Receipts</dt>
                  <dd className="font-semibold tabular-nums">
                    <MoneyText paise={data.cashBasisStatement.totalOperatingCashReceiptsPaise} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Less: Operating Expenses</dt>
                  <dd className="font-semibold text-[var(--warning)] tabular-nums">
                    -<MoneyText paise={data.cashBasisStatement.totalOperatingExpensesPaise} />
                  </dd>
                </div>
                <div className="flex justify-between border-t border-[var(--glass-border)] pt-2 text-sm font-bold">
                  <dt>Cash Operating Surplus</dt>
                  <dd
                    className={
                      data.cashBasisStatement.cashOperatingSurplusPaise >= 0
                        ? "text-[var(--success-ink)]"
                        : "text-[var(--danger-ink)]"
                    }
                  >
                    <MoneyText paise={data.cashBasisStatement.cashOperatingSurplusPaise} />
                  </dd>
                </div>
              </dl>
            </GlassCard>

            {/* Accrual-Basis Statement */}
            <GlassCard className="space-y-4">
              <div>
                <h2 className="heading-section">2. Accrual-Basis Operating Statement</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Charges billed/earned regardless of cash collection timing
                </p>
              </div>
              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Rent Billed / Earned</dt>
                  <dd className="font-semibold tabular-nums">
                    <MoneyText paise={data.accrualBasisStatement.rentChargedPaise} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Electricity Billed</dt>
                  <dd className="font-semibold tabular-nums">
                    <MoneyText paise={data.accrualBasisStatement.electricityBilledPaise} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Cleaning &amp; Other Billed</dt>
                  <dd className="font-semibold tabular-nums">
                    <MoneyText paise={data.accrualBasisStatement.otherChargesBilledPaise} />
                  </dd>
                </div>
                <div className="flex justify-between border-t border-[var(--glass-border)] pt-2">
                  <dt className="font-medium">Total Accrued Revenue</dt>
                  <dd className="font-semibold tabular-nums">
                    <MoneyText paise={data.accrualBasisStatement.totalAccruedOperatingRevenuePaise} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Less: Operating Expenses</dt>
                  <dd className="font-semibold text-[var(--warning)] tabular-nums">
                    -<MoneyText paise={data.accrualBasisStatement.totalOperatingExpensesPaise} />
                  </dd>
                </div>
                <div className="flex justify-between border-t border-[var(--glass-border)] pt-2 text-sm font-bold">
                  <dt>Accrual Operating Surplus</dt>
                  <dd
                    className={
                      data.accrualBasisStatement.accrualOperatingSurplusPaise >= 0
                        ? "text-[var(--success-ink)]"
                        : "text-[var(--danger-ink)]"
                    }
                  >
                    <MoneyText paise={data.accrualBasisStatement.accrualOperatingSurplusPaise} />
                  </dd>
                </div>
              </dl>
            </GlassCard>

            {/* Deposit Liability Movement */}
            <GlassCard className="space-y-4">
              <div>
                <h2 className="heading-section">3. Security Deposit Liability Report</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Balance-sheet liabilities (never combined into income or expenses)
                </p>
              </div>
              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Deposits Collected in Period</dt>
                  <dd className="font-semibold tabular-nums">
                    <MoneyText paise={data.depositLiabilityReport.collectedInPeriodPaise} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Settlement Deductions in Period</dt>
                  <dd className="font-semibold tabular-nums">
                    <MoneyText paise={data.depositLiabilityReport.deductionsInPeriodPaise} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Refunds Paid in Period</dt>
                  <dd className="font-semibold tabular-nums">
                    <MoneyText paise={data.depositLiabilityReport.refundsPaidInPeriodPaise} />
                  </dd>
                </div>
                <div className="flex justify-between border-t border-[var(--glass-border)] pt-2 text-sm font-bold">
                  <dt>Net Deposits Held Currently</dt>
                  <dd className="text-[var(--accent-ink)] tabular-nums">
                    <MoneyText paise={data.depositLiabilityReport.totalDepositsCurrentlyHeldPaise} />
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Pending Deposit Shortfalls</dt>
                  <dd className="font-semibold text-[var(--warning)] tabular-nums">
                    <MoneyText paise={data.depositLiabilityReport.totalPendingDepositsPaise} />
                  </dd>
                </div>
              </dl>
            </GlassCard>
          </div>
        </div>
      )}
    </div>
  );
}
