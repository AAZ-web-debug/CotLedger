"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  ArrowUpRight,
  BedDouble,
  ChevronDown,
  CreditCard,
  IndianRupee,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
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
  EmptyState,
  GlassCard,
  GlassTabs,
  MetricCard,
  MoneyText,
  SectionHeader,
  StatusBadge,
  statusToVariant,
  TimelineList,
} from "@/components/ui/primitives";
import { formatIndianDate } from "@/lib/dates/calendar";
import { notify } from "@/components/ui/feedback";
import { fromCaughtError, readApiResponse } from "@/lib/errors/client-errors";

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

export interface RecentActivityItem {
  id: string;
  action: string;
  entityType: string;
  summary: string;
  actorName: string;
  createdAt: string;
}

function formatShortTimestamp(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function DashboardClient({
  initialData,
  recentActivity = [],
  userName,
}: {
  initialData: DashboardData;
  recentActivity?: RecentActivityItem[];
  userName: string;
}) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [trackerTab, setTrackerTab] = useState<
    "overdue" | "today" | "next7" | "next30" | "paid"
  >("overdue");
  const [reconciling, setReconciling] = useState(false);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (
        actionsMenuRef.current &&
        !actionsMenuRef.current.contains(e.target as Node)
      ) {
        setActionsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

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
      const parsed = await readApiResponse<{ chargesCreated: number }>(
        res,
        "Rent reconciliation failed."
      );
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        "Billing synced",
        `${parsed.data.chargesCreated} new rent charge(s) generated.`
      );
      const refreshed = await fetch("/api/dashboard", { cache: "no-store" }).then((r) =>
        r.json()
      );
      setData(refreshed);
      router.refresh();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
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

  const hasChartData = data.chartSeries.some(
    (m) =>
      m.rentCollected > 0 ||
      m.electricityCollected > 0 ||
      m.expenses > 0 ||
      m.surplus !== 0
  );

  const potentialMonthlyRentPaise = Math.max(
    1,
    data.kpis.occupiedBedCount * 200000
  );
  const rentCollectionProgress =
    data.kpis.occupiedBedCount > 0
      ? Math.min(
          100,
          Math.round(
            (data.kpis.rentCollectedThisMonthPaise / potentialMonthlyRentPaise) *
              100
          )
        )
      : 0;

  return (
    <div className="space-y-6">
      {/* Executive Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--accent-ink)]">
            {data.property.name} · {data.property.city}
          </p>
          <h1 className="heading-page mt-1 text-[var(--text-primary)]">
            {greeting}, {userName.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {formatIndianDate(data.today)} · Reporting Period{" "}
            <span className="font-medium text-[var(--text-primary)] tabular-nums">
              {data.today.slice(0, 7)}
            </span>
          </p>
        </div>

        {/* One Primary Action + Compact Secondary Action Menu */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div ref={actionsMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setActionsMenuOpen((v) => !v)}
              aria-expanded={actionsMenuOpen}
              className="glass-button-secondary inline-flex h-10 items-center gap-1.5 px-3.5 text-xs font-medium"
            >
              <span>Operations</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
            </button>

            {actionsMenuOpen && (
              <div className="glass-elevated absolute right-0 top-12 z-40 w-60 p-1.5 animate-cot-in">
                <button
                  type="button"
                  disabled={reconciling}
                  onClick={() => {
                    setActionsMenuOpen(false);
                    void handleReconcileBilling();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 text-[var(--accent-ink)] ${
                      reconciling ? "animate-spin" : ""
                    }`}
                    aria-hidden="true"
                  />
                  {reconciling ? "Syncing..." : "Sync Rent Cycles"}
                </button>
                <Link
                  href="/onboarding"
                  onClick={() => setActionsMenuOpen(false)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                >
                  <UserPlus className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                  Onboard Tenant
                </Link>
                <Link
                  href="/electricity?action=new"
                  onClick={() => setActionsMenuOpen(false)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                >
                  <Zap className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                  Enter Electricity Bill
                </Link>
                <Link
                  href="/expenses?action=new"
                  onClick={() => setActionsMenuOpen(false)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                >
                  <Wallet className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                  Record Expense
                </Link>
                <Link
                  href="/checkout"
                  onClick={() => setActionsMenuOpen(false)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                  Notice &amp; Checkout
                </Link>
                <Link
                  href="/operations/reminders"
                  onClick={() => setActionsMenuOpen(false)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                  Send Reminders
                </Link>
              </div>
            )}
          </div>

          <Link
            href="/rent-payments?action=record"
            className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Record Payment
          </Link>
        </div>
      </header>

      {/* Bento Row 1: 4 Hero Priority Metrics */}
      <section aria-label="Primary metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          featured
          tone="success"
          label="Rent Collected (This Month)"
          value={<MoneyText paise={data.kpis.rentCollectedThisMonthPaise} />}
          icon={<IndianRupee className="h-4 w-4" aria-hidden="true" />}
          href="/rent-payments"
          subtext={
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span>Cash allocated to rent</span>
                <span className="tabular-nums font-medium">
                  {data.kpis.occupiedBedCount > 0 ? `${rentCollectionProgress}% of billed target` : "No active tenants"}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className="h-full rounded-full bg-[#08704F] dark:bg-emerald-400 transition-all duration-300"
                  style={{ width: `${rentCollectionProgress}%` }}
                />
              </div>
            </div>
          }
        />

        <MetricCard
          featured
          tone={data.kpis.totalOutstandingDuesPaise > 0 ? "danger" : "neutral"}
          label="Total Outstanding Dues"
          value={<MoneyText paise={data.kpis.totalOutstandingDuesPaise} />}
          icon={<CreditCard className="h-4 w-4" aria-hidden="true" />}
          href="/outstanding"
          tooltip="Gross unpaid rent, electricity, and other tenant charges before considering any refundable security deposit."
          subtext={
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span>
                Rent: <MoneyText paise={data.kpis.totalPendingRentPaise} />
              </span>
              <span>
                Electricity: <MoneyText paise={data.kpis.totalPendingElectricityPaise} />
              </span>
            </div>
          }
        />

        <MetricCard
          featured
          tone="brand"
          label="Occupancy Rate"
          value={
            <span>
              {data.kpis.occupancyRatePercent}%{" "}
              <span className="text-base font-normal text-[var(--text-secondary)]">
                ({data.kpis.occupiedBedCount}/{data.kpis.totalBedCount} cots)
              </span>
            </span>
          }
          icon={<BedDouble className="h-4 w-4" aria-hidden="true" />}
          href="/rooms"
          subtext={
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span>Max rent ₹16,000/mo at 8/8 cots</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className="h-full rounded-full bg-[#1F1A71] dark:bg-indigo-400 transition-all duration-300"
                  style={{ width: `${data.kpis.occupancyRatePercent}%` }}
                />
              </div>
            </div>
          }
        />

        <MetricCard
          featured
          tone={data.kpis.monthlyOperatingSurplusPaise >= 0 ? "success" : "danger"}
          label="Monthly Operating Surplus"
          value={<MoneyText paise={data.kpis.monthlyOperatingSurplusPaise} />}
          icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
          href="/reports"
          tooltip="Cash rent and electricity collected this month minus operating expenses. Security deposits held are excluded."
          subtext={
            <span className="text-[11px]">
              Expenses: <MoneyText paise={data.kpis.monthlyExpensesPaise} /> · Excl. deposits
            </span>
          }
        />
      </section>

      {/* Bento Row 2: Secondary Financial Strip (Preserves all 10 Dashboard Metrics) */}
      <section aria-label="Secondary financial metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <MetricCard
          label="Pending Rent"
          value={<MoneyText paise={data.kpis.totalPendingRentPaise} />}
          tone={data.kpis.totalPendingRentPaise > 0 ? "warning" : "neutral"}
          subtext="Accrued unpaid rent"
        />
        <MetricCard
          label="Pending Electricity"
          value={<MoneyText paise={data.kpis.totalPendingElectricityPaise} />}
          subtext="Unpaid tenant shares"
        />
        <MetricCard
          label="Deposits Held"
          value={<MoneyText paise={data.kpis.securityDepositsHeldPaise} />}
          tone="brand"
          tooltip="Refundable tenant liabilities (₹5,000 standard per cot; ₹40,000 full-occupancy standard)."
          subtext="Refundable liability"
        />
        <MetricCard
          label="Pending Deposits"
          value={<MoneyText paise={data.kpis.pendingSecurityDepositsPaise} />}
          subtext="Shortfall vs ₹5,000 policy"
        />
        <MetricCard
          label="Net Recoverable"
          value={<MoneyText paise={data.kpis.netRecoverableBeyondDepositsPaise} />}
          tone={data.kpis.netRecoverableBeyondDepositsPaise > 0 ? "danger" : "neutral"}
          tooltip="Hypothetical dues remaining if available security deposits were applied."
          subtext="Beyond deposits"
        />
        <MetricCard
          label="Monthly Expenses"
          value={<MoneyText paise={data.kpis.monthlyExpensesPaise} />}
          subtext="Operating cash outflows"
        />
      </section>

      {/* Bento Row 3: Financial Chart + 8-Cot Occupancy Overview */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <GlassCard className="xl:col-span-7 flex flex-col justify-between">
          <SectionHeader
            title="Cash Collections vs Operating Expenses"
            subtitle="Last 6 months in INR (persisted payments minus operating expenses, excluding deposits)"
            actions={
              <Link
                href="/reports"
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-ink)] hover:underline"
              >
                Full Statements <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          />

          <div className="mt-4 h-72 w-full">
            {!hasChartData ? (
              <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--glass-bg-subtle)] px-6 text-center">
                <TrendingUp className="mb-2.5 h-8 w-8 text-[var(--accent-ink)] opacity-75" aria-hidden="true" />
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  No financial cashflow recorded yet
                </p>
                <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
                  Once tenants join and rent, electricity, or expenses are logged, this chart displays real monthly collections and operating surplus.
                </p>
                <Link
                  href="/onboarding"
                  className="glass-button-secondary mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Onboard First Tenant
                </Link>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.chartSeries} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} axisLine={false} tickLine={false} />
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
                  <Bar dataKey="rentCollected" name="Rent (₹)" fill="#1F1A71" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="electricityCollected" name="Electricity (₹)" fill="#5B54D6" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses (₹)" fill="#D97706" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="surplus" name="Surplus (₹)" fill="#08704F" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </GlassCard>

        {/* Schematic 8-Cot Quick Map */}
        <GlassCard className="xl:col-span-5">
          <SectionHeader
            title="8-Cot Schematic Overview"
            subtitle="2 BHK · 3 accommodation areas · Click a cot to act"
            actions={
              <Link
                href="/rooms"
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-ink)] hover:underline"
              >
                Cot Map <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          />

          <div className="mt-4 space-y-3">
            {rooms.map((room) => (
              <div
                key={room.roomName}
                className="rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {room.roomName}
                  </span>
                  <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                    {
                      room.beds.filter(
                        (b) => b.status === "OCCUPIED" || b.status === "NOTICE_PERIOD"
                      ).length
                    }
                    /{room.beds.length} occupied
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {room.beds.map((bed) => {
                    const targetHref = bed.tenancyId
                      ? `/tenants/${bed.tenancyId}`
                      : `/onboarding?bedId=${bed.id}`;
                    return (
                      <Link
                        key={bed.id}
                        href={targetHref}
                        className="group flex flex-col justify-between rounded-xl border border-[var(--glass-border)] bg-[var(--bg-card)]/80 p-2.5 transition hover:-translate-y-0.5 hover:border-[var(--accent-border)]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {bed.code}
                          </span>
                          <StatusBadge
                            label={bed.status.replace(/_/g, " ")}
                            variant={statusToVariant(bed.status)}
                          />
                        </div>
                        <p className="mt-2 truncate text-[11px] font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">
                          {bed.tenantName
                            ? bed.tenantName
                            : bed.reservation
                              ? `Reserved: ${bed.reservation.applicantName}`
                              : "Available · ₹2,000"}
                        </p>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      </section>

      {/* Bento Row 4: Rent Deadline Tracker & Action Centre */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <GlassCard className="lg:col-span-8">
          <div className="mb-4 flex flex-col gap-3">
            <SectionHeader title="Rent Deadline Tracker" subtitle="Individual anchor-day rent cycles" />
            <GlassTabs
              ariaLabel="Rent deadline windows"
              value={trackerTab}
              onChange={setTrackerTab}
              tabs={[
                { id: "overdue", label: "Overdue", count: data.tracker.overdueRent.length },
                { id: "today", label: "Due Today", count: data.tracker.dueTodayRent.length },
                { id: "next7", label: "Next 7d", count: data.tracker.dueNext7DaysRent.length },
                { id: "next30", label: "Next 30d", count: data.tracker.upcoming30DaysRent.length },
                { id: "paid", label: "Paid", count: data.tracker.recentlyPaidRent.length },
              ]}
            />
          </div>

          {activeTrackerRows.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" aria-hidden="true" />}
              title="No rent items in this window"
              description="Rent obligations appear here automatically once tenants are onboarded and billing cycles are active."
              action={
                data.kpis.occupiedBedCount === 0 ? (
                  <Link href="/onboarding" className="glass-button-secondary px-3.5 py-2 text-xs font-medium">
                    Onboard Tenant
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--glass-border)] text-xs text-[var(--text-secondary)]">
                    <th scope="col" className="pb-2.5 font-medium">Tenant</th>
                    <th scope="col" className="pb-2.5 font-medium">Cot</th>
                    <th scope="col" className="pb-2.5 font-medium">Due Date</th>
                    <th scope="col" className="pb-2.5 text-right font-medium">Amount</th>
                    <th scope="col" className="pb-2.5 font-medium">Status</th>
                    <th scope="col" className="pb-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]">
                  {activeTrackerRows.map((row) => (
                    <tr key={row.chargeId} className="hover:bg-[var(--bg-elevated)]/40">
                      <td className="py-3 font-medium text-[var(--text-primary)]">
                        <Link href={`/tenants/${row.tenancyId}`} className="hover:underline">
                          {row.tenantName}
                        </Link>
                      </td>
                      <td className="py-3 text-xs text-[var(--text-secondary)]">{row.bedCode}</td>
                      <td className="py-3 text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatIndianDate(row.dueDate)}
                        {row.overdueDays > 0 && (
                          <span className="ml-1.5 font-medium text-[var(--danger-ink)]">
                            ({row.overdueDays}d late)
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right font-semibold tabular-nums">
                        <MoneyText paise={row.outstandingPaise} />
                      </td>
                      <td className="py-3">
                        <StatusBadge
                          label={row.status.replace(/_/g, " ")}
                          variant={statusToVariant(row.status)}
                        />
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-2.5">
                          {row.status !== "PAID" && (
                            <Link
                              href={`/rent-payments?action=record&tenancyId=${row.tenancyId}`}
                              className="text-xs font-semibold text-[var(--accent-ink)] hover:underline"
                            >
                              Pay
                            </Link>
                          )}
                          <Link
                            href={`/operations/reminders?tenancyId=${row.tenancyId}`}
                            className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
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
        </GlassCard>

        {/* Action Centre */}
        <GlassCard className="lg:col-span-4 flex flex-col">
          <SectionHeader
            title="Action Centre"
            subtitle={`${data.alerts.length} active alert(s)`}
          />
          <div className="mt-4 flex-1">
            {data.alerts.length === 0 ? (
              <div className="flex h-full min-h-[190px] flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--glass-bg-subtle)] px-4 text-center">
                <ShieldCheck className="mb-2 h-8 w-8 text-[var(--success-ink)]" aria-hidden="true" />
                <p className="text-sm font-semibold text-[var(--text-primary)]">All Clear</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  No missing identity documents, pending deposit refunds, or overdue items require attention.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {data.alerts.map((alert, i) => (
                  <li key={i}>
                    <Link
                      href={alert.href}
                      className="flex items-start gap-2.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-xs transition hover:border-[var(--accent-border)]"
                    >
                      <AlertTriangle
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          alert.severity === "danger"
                            ? "text-[var(--danger-ink)]"
                            : alert.severity === "warning"
                              ? "text-[var(--warning)]"
                              : "text-[var(--accent-ink)]"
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
          </div>
        </GlassCard>
      </section>

      {/* Bento Row 5: Recent Activity Timeline */}
      <GlassCard>
        <SectionHeader
          title="Recent Activity"
          subtitle="Latest persisted audit trail across property operations"
          actions={
            <Link
              href="/admin/audit-logs"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-ink)] hover:underline"
            >
              Audit Logs <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          }
        />
        <div className="mt-4">
          {recentActivity.length === 0 ? (
            <EmptyState
              icon={<Activity className="h-6 w-6" aria-hidden="true" />}
              title="No recent activity recorded"
              description="Every tenant onboarding, payment allocation, electricity split, policy change, and checkout settlement will appear in this audit timeline."
            />
          ) : (
            <TimelineList
              items={recentActivity.map((item) => ({
                id: item.id,
                title: item.summary,
                subtitle: `${item.actorName} · ${item.entityType}`,
                timestamp: formatShortTimestamp(item.createdAt),
                badge: { label: item.action.replace(/_/g, " "), variant: "neutral" },
                tone: "brand",
              }))}
            />
          )}
        </div>
      </GlassCard>
    </div>
  );
}
