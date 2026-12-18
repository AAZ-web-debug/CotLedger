"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, MessageSquare, Receipt } from "lucide-react";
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
import { formatIndianDate } from "@/lib/dates/calendar";
import { notify } from "@/components/ui/feedback";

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
      .catch(() => notify.error("Failed to load outstanding dues"))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter]);

  const filtered = useMemo(
    () => (overdueOnly ? rows.filter((r) => r.overdueDays > 0) : rows),
    [rows, overdueOnly]
  );

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, r) => ({
        gross: acc.gross + r.summary.grossOutstandingPaise,
        rentElec:
          acc.rentElec +
          r.summary.currentRentOutstandingPaise +
          r.summary.previousRentArrearsPaise +
          r.summary.electricityOutstandingPaise,
        other: acc.other + r.summary.otherChargesOutstandingPaise,
        depositsHeld: acc.depositsHeld + r.summary.availableDepositPaise,
        netRecoverable: acc.netRecoverable + r.summary.netRecoverableBeyondDepositPaise,
      }),
      { gross: 0, rentElec: 0, other: 0, depositsHeld: 0, netRecoverable: 0 }
    );
  }, [filtered]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Receivables & Collection"
        title="Outstanding Dues"
        subtitle="Master per-tenant ledger: actual gross operational dues remain visible separately from hypothetical security deposit offsets."
        actions={
          <>
            <a
              href="/api/reports/export?report=outstanding&format=csv"
              className="glass-button-secondary inline-flex h-10 items-center gap-1.5 px-3.5 text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </a>
            <a
              href="/api/reports/export?report=outstanding&format=xlsx"
              className="glass-button-secondary inline-flex h-10 items-center gap-1.5 px-3.5 text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export XLSX
            </a>
          </>
        }
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <MetricCard
          label="Gross Rent & Electricity"
          value={<MoneyText paise={totals.rentElec} />}
          tone={totals.rentElec > 0 ? "warning" : "neutral"}
          subtext="Before any deposit offset"
        />
        <MetricCard
          label="Gross Total Dues"
          value={<MoneyText paise={totals.gross} />}
          tone={totals.gross > 0 ? "warning" : "neutral"}
          subtext={
            <span>
              Includes other: <MoneyText paise={totals.other} />
            </span>
          }
        />
        <MetricCard
          label="Security Deposits Held"
          value={<MoneyText paise={totals.depositsHeld} />}
          tone="brand"
          subtext="Held separately (not auto-deducted)"
        />
        <MetricCard
          label="Net Recoverable Beyond Deposits"
          value={<MoneyText paise={totals.netRecoverable} />}
          tone={totals.netRecoverable > 0 ? "danger" : "success"}
          tooltip="Informational hypothetical shortfall after available deposit and unapplied credits."
          subtext="Hypothetical excess balance"
        />
      </div>

      {/* Filters */}
      <GlassCard className="flex flex-wrap items-center justify-between gap-3 p-4">
        <GlassTabs
          ariaLabel="Tenancy status scope"
          value={statusFilter}
          onChange={(s) => {
            setLoading(true);
            setStatusFilter(s);
          }}
          tabs={[
            { id: "ACTIVE", label: "Active & Notice" },
            { id: "VACATED", label: "Vacated" },
            { id: "ALL", label: "All Tenancies" },
          ]}
        />

        <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => setOverdueOnly(e.target.checked)}
            className="h-4 w-4"
          />
          Overdue only
        </label>
      </GlassCard>

      {loading ? (
        <SkeletonBlock className="h-64" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-6 w-6" aria-hidden="true" />}
          title="No outstanding records"
          description="No tenants match this filter, or all tenant accounts are currently clear."
        />
      ) : (
        <>
          <div className="glass-table-wrap hidden lg:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-[var(--text-secondary)]">
                  <tr>
                    <th scope="col" className="px-3 py-3 font-medium">Tenant / Cot</th>
                    <th scope="col" className="px-3 py-3 font-medium">Next Due</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Current Rent</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Rent Arrears</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Electricity</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Other</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Gross Dues</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Pending Dep.</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Avail. Dep.</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Credits</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Net Recoverable</th>
                    <th scope="col" className="px-3 py-3 font-medium">Status</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]">
                  {filtered.map((r) => (
                    <tr key={r.tenancyId} className="hover:bg-[var(--bg-elevated)]/40">
                      <td className="px-3 py-3">
                        <Link
                          href={`/tenants/${r.tenancyId}`}
                          className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent-ink)] hover:underline"
                        >
                          {r.tenantName}
                        </Link>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          {r.roomName} · {r.bedCode}
                        </p>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                        {r.nextRentDueDate ? formatIndianDate(r.nextRentDueDate) : "—"}
                        {r.overdueDays > 0 && (
                          <p className="font-medium text-[var(--danger-ink)]">
                            {r.overdueDays}d late
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <MoneyText paise={r.summary.currentRentOutstandingPaise} />
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <MoneyText paise={r.summary.previousRentArrearsPaise} />
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <MoneyText paise={r.summary.electricityOutstandingPaise} />
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <MoneyText paise={r.summary.otherChargesOutstandingPaise} />
                      </td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums">
                        <MoneyText paise={r.summary.grossOutstandingPaise} />
                      </td>
                      <td className="px-3 py-3 text-right text-[var(--warning)] tabular-nums">
                        <MoneyText paise={r.summary.pendingDepositPaise} />
                      </td>
                      <td className="px-3 py-3 text-right text-[var(--accent-ink)] tabular-nums">
                        <MoneyText paise={r.summary.availableDepositPaise} />
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <MoneyText paise={r.summary.unappliedCreditsPaise} />
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-[var(--danger-ink)] tabular-nums">
                        <MoneyText paise={r.summary.netRecoverableBeyondDepositPaise} />
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge
                          label={r.paymentStatus.replace(/_/g, " ")}
                          variant={statusToVariant(r.paymentStatus)}
                        />
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap space-x-2">
                        <Link
                          href={`/rent-payments?action=record&tenancyId=${r.tenancyId}`}
                          className="font-semibold text-[var(--accent-ink)] hover:underline"
                        >
                          Pay
                        </Link>
                        <Link
                          href={`/operations/reminders?tenancyId=${r.tenancyId}`}
                          className="inline-flex items-center gap-0.5 text-[var(--text-secondary)] hover:underline"
                        >
                          <MessageSquare className="h-3 w-3" aria-hidden="true" /> Remind
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile / Tablet Cards */}
          <div className="space-y-3 lg:hidden">
            {filtered.map((r) => (
              <GlassCard key={r.tenancyId} className="p-4 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link href={`/tenants/${r.tenancyId}`} className="text-sm font-semibold hover:underline">
                      {r.tenantName}
                    </Link>
                    <p className="text-[var(--text-secondary)]">{r.roomName} · {r.bedCode}</p>
                  </div>
                  <StatusBadge label={r.paymentStatus.replace(/_/g, " ")} variant={statusToVariant(r.paymentStatus)} />
                </div>
                <div className="grid grid-cols-3 gap-2 border-y border-[var(--glass-border)] py-2.5">
                  <div>
                    <p className="text-[10px] text-[var(--text-secondary)]">Gross Dues</p>
                    <p className="font-bold"><MoneyText paise={r.summary.grossOutstandingPaise} /></p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[var(--text-secondary)]">Deposit Held</p>
                    <p className="font-semibold text-[var(--accent-ink)]"><MoneyText paise={r.summary.availableDepositPaise} /></p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-[var(--text-secondary)]">Net Beyond Dep</p>
                    <p className="font-semibold text-[var(--danger-ink)]"><MoneyText paise={r.summary.netRecoverableBeyondDepositPaise} /></p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-3">
                  <Link href={`/operations/reminders?tenancyId=${r.tenancyId}`} className="glass-button-secondary px-3 py-1.5 font-medium">
                    Remind
                  </Link>
                  <Link href={`/rent-payments?action=record&tenancyId=${r.tenancyId}`} className="glass-button-primary px-3 py-1.5 font-semibold">
                    Record Payment
                  </Link>
                </div>
              </GlassCard>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
