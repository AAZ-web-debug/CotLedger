"use client";

import React, { useEffect, useState } from "react";
import { Download } from "lucide-react";
import {
  Card,
  MoneyText,
  PageHeader,
  SkeletonBlock,
} from "@/components/ui/primitives";
import { todayIST } from "@/lib/dates/calendar";
import { toast } from "sonner";

export default function ReportsPage() {
  const [preset, setPreset] = useState("this_month");
  const [from, setFrom] = useState(todayIST().slice(0, 8) + "01");
  const [to, setTo] = useState(todayIST());
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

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
      toast.error("Failed to load reports");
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial & Operational Reports"
        subtitle="Clear separation of Cash-Basis receipts, Accrual-Basis charges, and Refundable Deposit Liabilities"
        actions={
          <>
            <a
              href={`/api/reports/export?report=outstanding&format=xlsx&${exportQuery}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-elevated)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Outstanding (XLSX)
            </a>
            <a
              href={`/api/reports/export?report=payments&format=csv&${exportQuery}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-elevated)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Payments (CSV)
            </a>
            <a
              href={`/api/reports/export?report=expenses&format=xlsx&${exportQuery}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-elevated)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Expenses (XLSX)
            </a>
          </>
        }
      />

      <Card className="p-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "this_month", label: "This Month" },
            { id: "prev_month", label: "Previous Month" },
            { id: "last_3_months", label: "Last 3 Months" },
            { id: "last_6_months", label: "Last 6 Months" },
            { id: "this_fy", label: "This Financial Year (Apr–Mar)" },
            { id: "custom", label: "Custom Range" },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
                preset === p.id
                  ? "bg-blue-600 text-white"
                  : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {preset === "custom" && (
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium">From</label>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-xs" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium">To</label>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 text-xs" />
            </div>
            <button type="button" onClick={loadReports} className="btn-primary h-9 px-3.5 text-xs font-semibold">Apply</button>
          </div>
        )}
      </Card>

      {loading || !data ? (
        <SkeletonBlock className="h-64" />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Cash-Basis Statement */}
          <Card className="p-5 space-y-3">
            <div>
              <h2 className="text-base font-semibold">Cash-Basis Operating Statement</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Actual cash receipts &amp; operating expenses ({data.range.from} to {data.range.to})
              </p>
            </div>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Rent Cash Collected</dt>
                <dd className="font-semibold"><MoneyText paise={data.cashBasisStatement.rentCollectedPaise} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Electricity Cash Recovered</dt>
                <dd className="font-semibold"><MoneyText paise={data.cashBasisStatement.electricityRecoveredPaise} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Other Charges Collected</dt>
                <dd className="font-semibold"><MoneyText paise={data.cashBasisStatement.otherChargesCollectedPaise} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Advance Credits Received</dt>
                <dd className="font-semibold"><MoneyText paise={data.cashBasisStatement.advanceCreditsReceivedPaise} /></dd>
              </div>
              <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2">
                <dt className="font-medium">Total Operating Cash Receipts</dt>
                <dd className="font-semibold"><MoneyText paise={data.cashBasisStatement.totalOperatingCashReceiptsPaise} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Less: Operating Expenses</dt>
                <dd className="font-semibold text-amber-600">-<MoneyText paise={data.cashBasisStatement.totalOperatingExpensesPaise} /></dd>
              </div>
              <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2 text-sm font-bold">
                <dt>Cash Operating Surplus</dt>
                <dd className={data.cashBasisStatement.cashOperatingSurplusPaise >= 0 ? "text-emerald-600" : "text-red-600"}>
                  <MoneyText paise={data.cashBasisStatement.cashOperatingSurplusPaise} />
                </dd>
              </div>
            </dl>
          </Card>

          {/* Accrual-Basis Statement */}
          <Card className="p-5 space-y-3">
            <div>
              <h2 className="text-base font-semibold">Accrual-Basis Operating Statement</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Charges billed/earned regardless of cash timing
              </p>
            </div>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Rent Billed / Earned</dt>
                <dd className="font-semibold"><MoneyText paise={data.accrualBasisStatement.rentChargedPaise} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Electricity Billed</dt>
                <dd className="font-semibold"><MoneyText paise={data.accrualBasisStatement.electricityBilledPaise} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Cleaning &amp; Other Billed</dt>
                <dd className="font-semibold"><MoneyText paise={data.accrualBasisStatement.otherChargesBilledPaise} /></dd>
              </div>
              <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2">
                <dt className="font-medium">Total Accrued Revenue</dt>
                <dd className="font-semibold"><MoneyText paise={data.accrualBasisStatement.totalAccruedOperatingRevenuePaise} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Less: Operating Expenses</dt>
                <dd className="font-semibold text-amber-600">-<MoneyText paise={data.accrualBasisStatement.totalOperatingExpensesPaise} /></dd>
              </div>
              <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2 text-sm font-bold">
                <dt>Accrual Operating Surplus</dt>
                <dd className={data.accrualBasisStatement.accrualOperatingSurplusPaise >= 0 ? "text-emerald-600" : "text-red-600"}>
                  <MoneyText paise={data.accrualBasisStatement.accrualOperatingSurplusPaise} />
                </dd>
              </div>
            </dl>
          </Card>

          {/* Deposit Liability Movement */}
          <Card className="p-5 space-y-3">
            <div>
              <h2 className="text-base font-semibold">Security Deposit Liability Report</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Balance-sheet liabilities (never mixed into rental income or operating expenses)
              </p>
            </div>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Deposits Collected in Period</dt>
                <dd className="font-semibold"><MoneyText paise={data.depositLiabilityReport.collectedInPeriodPaise} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Settlement Deductions in Period</dt>
                <dd className="font-semibold"><MoneyText paise={data.depositLiabilityReport.deductionsInPeriodPaise} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Refunds Paid in Period</dt>
                <dd className="font-semibold"><MoneyText paise={data.depositLiabilityReport.refundsPaidInPeriodPaise} /></dd>
              </div>
              <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2 text-sm font-bold">
                <dt>Net Deposits Held Currently</dt>
                <dd className="text-blue-600"><MoneyText paise={data.depositLiabilityReport.totalDepositsCurrentlyHeldPaise} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-secondary)]">Pending Deposit Shortfalls</dt>
                <dd className="font-semibold text-amber-600"><MoneyText paise={data.depositLiabilityReport.totalPendingDepositsPaise} /></dd>
              </div>
            </dl>
          </Card>
        </div>
      )}
    </div>
  );
}
