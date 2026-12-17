"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  BedDouble,
  CreditCard,
  MessageSquare,
  Plus,
  Receipt,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Wallet,
  Zap,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Card, MoneyText, StatusBadge, statusToVariant } from "@/components/ui/primitives";
import { formatIndianDate } from "@/lib/dates/calendar";
import { toast } from "sonner";

export interface DashboardData {
  property: { name: string; city: string; appName: string };
  today: string;
  kpis: {
    rentCollectedThisMonthPaise: number;
    electricityCollectedThisMonthPaise: number;
    totalPendingRentPaise: number;
    totalPendingElectricityPaise: number;
    totalOutstandingDuesPaise: number;
    securityDepositsHeldPaise: number;
    pendingSecurityDepositsPaise: number;
    netRecoverableBeyondDepositsPaise: number;
    monthlyExpensesPaise: number;
    monthlyOperatingSurplusPaise: number;
    occupancyRatePercent: number;
    occupiedBedCount: number;
    totalBedCount: number;
  };
  beds: Array<{
    id: string;
    code: string;
    label: string;
    roomCode: string;
    roomName: string;
    status: string;
    tenancyId: string | null;
    tenantName: string | null;
    joiningDate: string | null;
    nextRentDueDate: string | null;
    pendingRentPaise: number;
    pendingElectricityPaise: number;
    noticeStatus: string | null;
    reservation: { applicantName: string; expectedJoiningDate: string } | null;
  }>;
  tracker: {
    overdueRent: TrackerItem[];
    dueTodayRent: TrackerItem[];
    dueNext7DaysRent: TrackerItem[];
    upcoming30DaysRent: TrackerItem[];
    recentlyPaidRent: TrackerItem[];
  };
  alerts: Array<{
    type: string;
    severity: "warning" | "danger" | "info";
    title: string;
    detail: string;
    href: string;
  }>;
  chartSeries: Array<{
    month: string;
    rentCollected: number;
    electricityCollected: number;
    expenses: number;
    surplus: number;
  }>;
}

interface TrackerItem {
  chargeId: string;
  tenancyId: string;
  tenantName: string;
  bedCode: string;
  dueDate: string;
  outstandingPaise: number;
  overdueDays: number;
  status: string;
  mobileNumber: string;
}

export function DashboardClient({
  initialData,
  userName,
}: {
  initialData: DashboardData;
  userName: string;
}) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [trackerTab, setTrackerTab] = useState<
    "overdue" | "today" | "next7" | "next30" | "paid"
  >("overdue");
  const [reconciling, setReconciling] = useState(false);

  const hour = Number(
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      hour12: false,
    }).format(new Date())
  );
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  async function handleReconcileBilling() {
    setReconciling(true);
    try {
      const res = await fetch("/api/billing/reconcile", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to reconcile");
      toast.success(
        `Billing synced: ${json.chargesCreated} new rent charge(s) generated`
      );
      const refreshed = await fetch("/api/dashboard").then((r) => r.json());
      setData(refreshed);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reconciliation failed");
    } finally {
      setReconciling(false);
    }
  }

  const rooms = ["Room 1", "Room 2", "Room 3"].map((roomName) => ({
    roomName,
    beds: data.beds.filter((b) => b.roomName === roomName),
  }));

  const trackerMap = {
    overdue: data.tracker.overdueRent,
    today: data.tracker.dueTodayRent,
    next7: data.tracker.dueNext7DaysRent,
    next30: data.tracker.upcoming30DaysRent,
    paid: data.tracker.recentlyPaidRent,
  };
  const activeTrackerRows = trackerMap[trackerTab];

  const kpiCards = [
    {
      label: "Rent Collected (This Month)",
      paise: data.kpis.rentCollectedThisMonthPaise,
      sub: "Cash allocated to rent",
      tone: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Total Pending Rent",
      paise: data.kpis.totalPendingRentPaise,
      sub: "Accrued unpaid rent",
      tone: data.kpis.totalPendingRentPaise > 0 ? "text-amber-600 dark:text-amber-400" : "",
    },
    {
      label: "Pending Electricity",
      paise: data.kpis.totalPendingElectricityPaise,
      sub: "Unpaid tenant shares",
      tone: "",
    },
    {
      label: "Total Outstanding Dues",
      paise: data.kpis.totalOutstandingDuesPaise,
      sub: "Gross operational dues",
      tone: data.kpis.totalOutstandingDuesPaise > 0 ? "text-red-600 dark:text-red-400" : "",
    },
    {
      label: "Security Deposits Held",
      paise: data.kpis.securityDepositsHeldPaise,
      sub: "Refundable liability",
      tone: "text-blue-600 dark:text-blue-400",
    },
    {
      label: "Pending Security Deposits",
      paise: data.kpis.pendingSecurityDepositsPaise,
      sub: "Shortfall vs ₹5,000 policy",
      tone: "",
    },
    {
      label: "Net Recoverable Beyond Deposits",
      paise: data.kpis.netRecoverableBeyondDepositsPaise,
      sub: "After hypothetical deposit offset",
      tone:
        data.kpis.netRecoverableBeyondDepositsPaise > 0
          ? "text-red-600 dark:text-red-400"
          : "",
    },
    {
      label: "Monthly Expenses",
      paise: data.kpis.monthlyExpensesPaise,
      sub: "Operating cash outflows",
      tone: "",
    },
    {
      label: "Monthly Operating Surplus",
      paise: data.kpis.monthlyOperatingSurplusPaise,
      sub: "Cash receipts minus expenses",
      tone:
        data.kpis.monthlyOperatingSurplusPaise >= 0
          ? "text-emerald-600 dark:text-emerald-400"
          : "text-red-600 dark:text-red-400",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            {greeting}, {userName.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {data.property.name} • {formatIndianDate(data.today)} • Period{" "}
            {data.today.slice(0, 7)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleReconcileBilling}
            disabled={reconciling}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reconciling ? "animate-spin" : ""}`} aria-hidden="true" />
            {reconciling ? "Syncing..." : "Sync Rent Cycles"}
          </button>
          <Link
            href="/onboarding"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Tenant
          </Link>
          <Link
            href="/rent-payments?action=record"
            className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Record Payment
          </Link>
        </div>
      </div>

      {/* Quick Actions Bar */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { href: "/onboarding", label: "Add Tenant", Icon: UserPlus },
          { href: "/rent-payments?action=record", label: "Record Payment", Icon: CreditCard },
          { href: "/electricity?action=new", label: "Electricity Bill", Icon: Zap },
          { href: "/expenses?action=new", label: "Record Expense", Icon: Wallet },
          { href: "/checkout", label: "Initiate Checkout", Icon: Receipt },
          { href: "/operations/reminders", label: "Send Reminder", Icon: MessageSquare },
        ].map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            className="surface-card flex items-center gap-2.5 px-3.5 py-3 text-xs font-medium text-[var(--text-primary)] transition hover:border-blue-500/40 hover:bg-[var(--bg-elevated)]"
          >
            <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </Link>
        ))}
      </div>

      {/* 10 Financial Summary Cards */}
      <section aria-label="Financial summary">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          {kpiCards.map((kpi) => (
            <Card key={kpi.label} className="p-4">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                {kpi.label}
              </p>
              <p className={`mt-1.5 text-xl font-semibold tracking-tight ${kpi.tone}`}>
                <MoneyText paise={kpi.paise} />
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{kpi.sub}</p>
            </Card>
          ))}
          <Card className="p-4">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Occupancy Rate
            </p>
            <p className="mt-1.5 text-xl font-semibold tracking-tight tabular-nums text-[var(--text-primary)]">
              {data.kpis.occupancyRatePercent}%{" "}
              <span className="text-sm font-normal text-[var(--text-secondary)]">
                ({data.kpis.occupiedBedCount}/{data.kpis.totalBedCount} cots)
              </span>
            </p>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              Max monthly rent ₹16,000
            </p>
          </Card>
        </div>
      </section>

      {/* Occupancy Overview (8 Cots across 3 Rooms) */}
      <section aria-label="Occupancy overview">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Occupancy Overview (8 Cots • 2 BHK)
          </h2>
          <Link
            href="/rooms"
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            Manage Rooms &amp; Cots <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {rooms.map((room) => (
            <Card key={room.roomName} className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  {room.roomName}
                </h3>
                <span className="text-xs text-[var(--text-secondary)]">
                  {room.beds.filter((b) => b.status === "OCCUPIED" || b.status === "NOTICE_PERIOD").length}/
                  {room.beds.length} occupied
                </span>
              </div>
              <div className="space-y-2.5">
                {room.beds.map((bed) => {
                  const targetHref = bed.tenancyId
                    ? `/tenants/${bed.tenancyId}`
                    : `/onboarding?bedId=${bed.id}`;
                  return (
                    <Link
                      key={bed.id}
                      href={targetHref}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 transition hover:border-blue-500/40"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <BedDouble className="h-4 w-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
                          <span className="text-sm font-semibold text-[var(--text-primary)]">
                            {bed.code}
                          </span>
                          <StatusBadge
                            label={bed.status.replace(/_/g, " ")}
                            variant={statusToVariant(bed.status)}
                          />
                        </div>
                        <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
                          {bed.tenantName
                            ? `${bed.tenantName} • Due ${bed.nextRentDueDate ? formatIndianDate(bed.nextRentDueDate) : "Settled"}`
                            : bed.reservation
                              ? `Reserved for ${bed.reservation.applicantName}`
                              : "Click to onboard or reserve"}
                        </p>
                      </div>
                      {(bed.pendingRentPaise > 0 || bed.pendingElectricityPaise > 0) && (
                        <div className="text-right shrink-0">
                          <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                            <MoneyText paise={bed.pendingRentPaise + bed.pendingElectricityPaise} />
                          </p>
                          <p className="text-[10px] text-[var(--text-secondary)]">due</p>
                        </div>
                      )}
                    </Link>
                  );
                })}
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* Rent Deadline Tracker + Alerts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2 p-4 sm:p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Rent Deadline Tracker
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "overdue", label: `Overdue (${data.tracker.overdueRent.length})` },
                  { id: "today", label: `Due Today (${data.tracker.dueTodayRent.length})` },
                  { id: "next7", label: `Next 7d (${data.tracker.dueNext7DaysRent.length})` },
                  { id: "next30", label: `Next 30d (${data.tracker.upcoming30DaysRent.length})` },
                  { id: "paid", label: `Recent Paid (${data.tracker.recentlyPaidRent.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTrackerTab(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    trackerTab === tab.id
                      ? "bg-blue-600 text-white"
                      : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {activeTrackerRows.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
              No rent records in this category.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                    <th scope="col" className="pb-2.5 font-medium">Tenant</th>
                    <th scope="col" className="pb-2.5 font-medium">Cot</th>
                    <th scope="col" className="pb-2.5 font-medium">Due Date</th>
                    <th scope="col" className="pb-2.5 font-medium text-right">Amount</th>
                    <th scope="col" className="pb-2.5 font-medium">Status</th>
                    <th scope="col" className="pb-2.5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {activeTrackerRows.map((row) => (
                    <tr key={row.chargeId}>
                      <td className="py-2.5 font-medium text-[var(--text-primary)]">
                        <Link href={`/tenants/${row.tenancyId}`} className="hover:underline">
                          {row.tenantName}
                        </Link>
                      </td>
                      <td className="py-2.5 text-xs text-[var(--text-secondary)]">{row.bedCode}</td>
                      <td className="py-2.5 text-xs text-[var(--text-secondary)]">
                        {formatIndianDate(row.dueDate)}
                        {row.overdueDays > 0 && (
                          <span className="ml-1 text-red-600">({row.overdueDays}d late)</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right font-medium">
                        <MoneyText paise={row.outstandingPaise} />
                      </td>
                      <td className="py-2.5">
                        <StatusBadge
                          label={row.status.replace(/_/g, " ")}
                          variant={statusToVariant(row.status)}
                        />
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          {row.status !== "PAID" && (
                            <Link
                              href={`/rent-payments?action=record&tenancyId=${row.tenancyId}`}
                              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                            >
                              Pay
                            </Link>
                          )}
                          <Link
                            href={`/operations/reminders?tenancyId=${row.tenancyId}`}
                            className="text-xs font-medium text-[var(--text-secondary)] hover:underline"
                          >
                            Remind
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Tenant & Operational Alerts */}
        <Card className="p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Operational Alerts
            </h2>
            <span className="text-xs text-[var(--text-secondary)]">
              {data.alerts.length} active
            </span>
          </div>
          {data.alerts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <ShieldCheck className="h-8 w-8 text-emerald-600 mb-2" aria-hidden="true" />
              <p className="text-sm font-medium text-[var(--text-primary)]">All clear</p>
              <p className="text-xs text-[var(--text-secondary)]">
                No missing documents, pending refunds, or critical alerts.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {data.alerts.map((alert, i) => (
                <li key={i}>
                  <Link
                    href={alert.href}
                    className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3 text-xs transition hover:border-blue-500/40"
                  >
                    <AlertTriangle
                      className={`h-4 w-4 shrink-0 mt-0.5 ${
                        alert.severity === "danger"
                          ? "text-red-600"
                          : alert.severity === "warning"
                            ? "text-amber-600"
                            : "text-blue-600"
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--text-primary)]">{alert.title}</p>
                      <p className="mt-0.5 text-[var(--text-secondary)]">{alert.detail}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Financial Charts */}
      <Card className="p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              6-Month Cash Collections vs Expenses &amp; Surplus (₹)
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Calculated strictly from persisted payment allocations and operating expenses (excluding refundable deposits)
            </p>
          </div>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.chartSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="month" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="rentCollected" name="Rent Collected (₹)" fill="#2563EB" radius={[4, 4, 0, 0]} />
              <Bar dataKey="electricityCollected" name="Electricity (₹)" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expenses" name="Expenses (₹)" fill="#D97706" radius={[4, 4, 0, 0]} />
              <Bar dataKey="surplus" name="Operating Surplus (₹)" fill="#16A34A" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}
