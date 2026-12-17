"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Download, MessageSquare, Receipt } from "lucide-react";
import {
  Card,
  EmptyState,
  MoneyText,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { formatIndianDate } from "@/lib/dates/calendar";
import { toast } from "sonner";

export default function OutstandingPage() {
  const [statusFilter, setStatusFilter] = useState<"ACTIVE" | "VACATED" | "ALL">("ACTIVE");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(`/api/outstanding?status=${statusFilter}`)
      .then((r) => r.json())
      .then((d) => {
        if (active) setRows(d.rows || []);
      })
      .catch(() => toast.error("Failed to load outstanding dues"))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter]);

  const filtered = overdueOnly ? rows.filter((r) => r.overdueDays > 0) : rows;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Outstanding Dues"
        subtitle="Master per-tenant ledger: gross operational dues shown separately from security deposit offset"
        actions={
          <>
            <a
              href="/api/reports/export?report=outstanding&format=csv"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-elevated)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </a>
            <a
              href="/api/reports/export?report=outstanding&format=xlsx"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-elevated)]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export XLSX
            </a>
          </>
        }
      />

      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(["ACTIVE", "VACATED", "ALL"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
                statusFilter === s
                  ? "bg-blue-600 text-white"
                  : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
              }`}
            >
              {s === "ACTIVE" ? "Active & Notice" : s === "VACATED" ? "Vacated" : "All"}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => setOverdueOnly(e.target.checked)}
          />
          Overdue only
        </label>
      </Card>

      {loading ? (
        <SkeletonBlock className="h-64" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-6 w-6" />}
          title="No outstanding records"
          description="No tenants match the current filter."
        />
      ) : (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="px-3 py-3 font-medium">Tenant / Cot</th>
                  <th scope="col" className="px-3 py-3 font-medium">Next Due</th>
                  <th scope="col" className="px-3 py-3 font-medium text-right">Current Rent</th>
                  <th scope="col" className="px-3 py-3 font-medium text-right">Rent Arrears</th>
                  <th scope="col" className="px-3 py-3 font-medium text-right">Electricity</th>
                  <th scope="col" className="px-3 py-3 font-medium text-right">Other</th>
                  <th scope="col" className="px-3 py-3 font-medium text-right">Gross Dues</th>
                  <th scope="col" className="px-3 py-3 font-medium text-right">Pending Dep.</th>
                  <th scope="col" className="px-3 py-3 font-medium text-right">Avail. Dep.</th>
                  <th scope="col" className="px-3 py-3 font-medium text-right">Credits</th>
                  <th scope="col" className="px-3 py-3 font-medium text-right">Net Recoverable</th>
                  <th scope="col" className="px-3 py-3 font-medium">Status</th>
                  <th scope="col" className="px-3 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((r) => (
                  <tr key={r.tenancyId} className="hover:bg-[var(--bg-elevated)]/40">
                    <td className="px-3 py-3">
                      <Link href={`/tenants/${r.tenancyId}`} className="font-semibold text-blue-600 hover:underline dark:text-blue-400">
                        {r.tenantName}
                      </Link>
                      <p className="text-[11px] text-[var(--text-secondary)]">{r.roomName} • {r.bedCode}</p>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {r.nextRentDueDate ? formatIndianDate(r.nextRentDueDate) : "—"}
                      {r.overdueDays > 0 && <p className="text-red-600">{r.overdueDays}d late</p>}
                    </td>
                    <td className="px-3 py-3 text-right"><MoneyText paise={r.summary.currentRentOutstandingPaise} /></td>
                    <td className="px-3 py-3 text-right"><MoneyText paise={r.summary.previousRentArrearsPaise} /></td>
                    <td className="px-3 py-3 text-right"><MoneyText paise={r.summary.electricityOutstandingPaise} /></td>
                    <td className="px-3 py-3 text-right"><MoneyText paise={r.summary.otherChargesOutstandingPaise} /></td>
                    <td className="px-3 py-3 text-right font-bold"><MoneyText paise={r.summary.grossOutstandingPaise} /></td>
                    <td className="px-3 py-3 text-right text-amber-600"><MoneyText paise={r.summary.pendingDepositPaise} /></td>
                    <td className="px-3 py-3 text-right text-blue-600"><MoneyText paise={r.summary.availableDepositPaise} /></td>
                    <td className="px-3 py-3 text-right"><MoneyText paise={r.summary.unappliedCreditsPaise} /></td>
                    <td className="px-3 py-3 text-right font-semibold text-red-600"><MoneyText paise={r.summary.netRecoverableBeyondDepositPaise} /></td>
                    <td className="px-3 py-3">
                      <StatusBadge label={r.paymentStatus.replace(/_/g, " ")} variant={statusToVariant(r.paymentStatus)} />
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap space-x-2">
                      <Link href={`/rent-payments?action=record&tenancyId=${r.tenancyId}`} className="text-blue-600 hover:underline font-medium">Pay</Link>
                      <Link href={`/operations/reminders?tenancyId=${r.tenancyId}`} className="inline-flex items-center gap-0.5 text-[var(--text-secondary)] hover:underline">
                        <MessageSquare className="h-3 w-3" aria-hidden="true" /> Remind
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
