"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import {
  Card,
  MoneyText,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { formatIndianDate } from "@/lib/dates/calendar";
import { toast } from "sonner";

export default function DepositsPage() {
  const [data, setData] = useState<{ summaries: any[]; transactions: any[] } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/deposits")
      .then((r) => r.json())
      .then(setData)
      .catch(() => toast.error("Failed to load deposit ledger"))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-12 w-72" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  const totalHeld = data.summaries.reduce((s, r) => s + r.availableDepositPaise, 0);
  const totalPending = data.summaries
    .filter((r) => r.status === "ACTIVE" || r.status === "NOTICE_SERVING")
    .reduce((s, r) => s + r.pendingDepositPaise, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security Deposits"
        subtitle="Refundable tenant liabilities tracked separately from operating revenue and expenses (₹5,000 standard deposit)"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-[var(--text-secondary)]">Total Deposits Held</p>
          <p className="mt-1 text-2xl font-semibold text-blue-600 dark:text-blue-400">
            <MoneyText paise={totalHeld} />
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[var(--text-secondary)]">Pending Deposit Collection</p>
          <p className="mt-1 text-2xl font-semibold text-amber-600 dark:text-amber-400">
            <MoneyText paise={totalPending} />
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[var(--text-secondary)]">Standard Full Occupancy Liability</p>
          <p className="mt-1 text-2xl font-semibold">₹40,000</p>
        </Card>
      </div>

      <Card className="p-0 overflow-hidden">
        <div className="border-b border-[var(--border-subtle)] px-4 py-3 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-blue-600" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Per-Tenant Deposit Balances</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-xs text-[var(--text-secondary)]">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Tenant</th>
                <th scope="col" className="px-4 py-3 font-medium">Cot</th>
                <th scope="col" className="px-4 py-3 font-medium text-right">Required</th>
                <th scope="col" className="px-4 py-3 font-medium text-right">Collected</th>
                <th scope="col" className="px-4 py-3 font-medium text-right">Pending</th>
                <th scope="col" className="px-4 py-3 font-medium text-right">Available Held</th>
                <th scope="col" className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {data.summaries.map((s) => (
                <tr key={s.tenancyId}>
                  <td className="px-4 py-3 font-medium">
                    <Link href={`/tenants/${s.tenancyId}`} className="text-blue-600 hover:underline dark:text-blue-400">
                      {s.tenantName}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-xs">{s.bedCode}</td>
                  <td className="px-4 py-3 text-right"><MoneyText paise={s.requiredDepositPaise} /></td>
                  <td className="px-4 py-3 text-right"><MoneyText paise={s.depositCollectedPaise} /></td>
                  <td className="px-4 py-3 text-right text-amber-600"><MoneyText paise={s.pendingDepositPaise} /></td>
                  <td className="px-4 py-3 text-right font-semibold text-blue-600"><MoneyText paise={s.availableDepositPaise} /></td>
                  <td className="px-4 py-3"><StatusBadge label={s.status} variant={statusToVariant(s.status)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <h2 className="mb-3 text-base font-semibold">Deposit Transaction Ledger</h2>
        <div className="space-y-2">
          {data.transactions.map((t) => (
            <div key={t.id} className="flex items-center justify-between border-b border-[var(--border-subtle)] py-2 text-xs">
              <div>
                <p className="font-semibold">{t.tenantName} ({t.bedCode}) • {t.txnType.replace(/_/g, " ")}</p>
                <p className="text-[var(--text-secondary)]">{formatIndianDate(t.txnDate)} • {t.reason || "—"}</p>
              </div>
              <MoneyText paise={t.amountPaise} showPlus className="font-semibold text-sm" />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
