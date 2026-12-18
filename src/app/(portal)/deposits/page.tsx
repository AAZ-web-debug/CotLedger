"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import {
  EmptyState,
  GlassCard,
  MetricCard,
  MoneyText,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
  TimelineList,
} from "@/components/ui/primitives";
import { formatIndianDate } from "@/lib/dates/calendar";
import { notify } from "@/components/ui/feedback";

export default function DepositsPage() {
  const [data, setData] = useState<{ summaries: any[]; transactions: any[] } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/deposits")
      .then((r) => r.json())
      .then(setData)
      .catch(() => notify.error("Failed to load deposit ledger"))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-14 w-72" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  const totalHeld = data.summaries.reduce((s, r) => s + r.availableDepositPaise, 0);
  const totalPending = data.summaries
    .filter((r) => r.status === "ACTIVE" || r.status === "NOTICE_SERVING")
    .reduce((s, r) => s + r.pendingDepositPaise, 0);
  const totalRefunded = data.transactions
    .filter((t) => t.txnType === "REFUND_PAID" || t.amountPaise < 0)
    .reduce((s, t) => s + Math.abs(t.amountPaise), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Balance Sheet Liabilities"
        title="Security Deposits"
        subtitle="Refundable tenant liabilities tracked strictly separately from rental income and operating expenses (₹5,000 standard per cot)."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Total Deposits Held"
          value={<MoneyText paise={totalHeld} />}
          tone="brand"
          subtext="Available refundable liability"
        />
        <MetricCard
          label="Pending Deposit Collection"
          value={<MoneyText paise={totalPending} />}
          tone={totalPending > 0 ? "warning" : "neutral"}
          subtext="Active shortfall vs policy"
        />
        <MetricCard
          label="Refunds & Adjustments Out"
          value={<MoneyText paise={totalRefunded} />}
          tone="neutral"
          subtext="Liability repayments / deductions"
        />
        <MetricCard
          label="Standard Full Occupancy"
          value="₹40,000"
          tone="success"
          tooltip="Benchmark deposit liability across 8 occupied cots at ₹5,000 each — distinct from actual cash currently held."
          subtext="8 cots × ₹5,000 policy target"
        />
      </div>

      <div className="glass-table-wrap overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[var(--glass-border)] px-5 py-3.5">
          <ShieldCheck className="h-4 w-4 text-[var(--accent-ink)]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Per-Tenant Deposit Balances
          </h2>
        </div>
        {data.summaries.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<ShieldCheck className="h-6 w-6" aria-hidden="true" />}
              title="No deposit liabilities recorded"
              description="Security deposit balances appear here once residents are onboarded or migrated with held deposits."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-xs text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Tenant</th>
                  <th scope="col" className="px-4 py-3 font-medium">Cot</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Required</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Collected</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Pending</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Available Held</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--glass-border)]">
                {data.summaries.map((s) => (
                  <tr key={s.tenancyId} className="hover:bg-[var(--bg-elevated)]/40">
                    <td className="px-4 py-3 font-semibold">
                      <Link
                        href={`/tenants/${s.tenancyId}`}
                        className="text-[var(--text-primary)] hover:text-[var(--accent-ink)] hover:underline"
                      >
                        {s.tenantName}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-xs">{s.bedCode}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <MoneyText paise={s.requiredDepositPaise} />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <MoneyText paise={s.depositCollectedPaise} />
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-[var(--warning)] tabular-nums">
                      <MoneyText paise={s.pendingDepositPaise} />
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[var(--accent-ink)] tabular-nums">
                      <MoneyText paise={s.availableDepositPaise} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge label={s.status} variant={statusToVariant(s.status)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <GlassCard>
        <SectionHeader
          title="Deposit Transaction Ledger"
          subtitle="Immutable audit trail of deposit collections, settlement deductions, and refunds"
        />
        <div className="mt-4">
          {data.transactions.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No deposit transactions recorded yet.
            </p>
          ) : (
            <TimelineList
              items={data.transactions.map((t) => ({
                id: t.id,
                title: `${t.tenantName} (${t.bedCode}) · ${t.txnType.replace(/_/g, " ")}`,
                subtitle: t.reason || "Deposit ledger entry",
                timestamp: formatIndianDate(t.txnDate),
                badge: {
                  label: `₹${(Math.abs(t.amountPaise) / 100).toLocaleString("en-IN")}`,
                  variant: t.amountPaise >= 0 ? "success" : "warning",
                },
                tone: t.amountPaise >= 0 ? "success" : "warning",
              }))}
            />
          )}
        </div>
      </GlassCard>
    </div>
  );
}
