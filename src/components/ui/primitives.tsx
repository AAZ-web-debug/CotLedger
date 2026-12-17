"use client";

import React from "react";
import { clsx } from "clsx";

export function MoneyText({
  paise,
  className,
  showPlus,
}: {
  paise: number;
  className?: string;
  showPlus?: boolean;
}) {
  const abs = Math.abs(paise);
  const hasDecimals = abs % 100 !== 0;
  const formatted = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  }).format(abs / 100);

  const prefix = paise < 0 ? "-" : paise > 0 && showPlus ? "+" : "";
  return <span className={clsx("tabular-nums", className)}>{prefix}{formatted}</span>;
}

type BadgeVariant =
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "purple";

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral:
    "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20",
  success:
    "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
  warning:
    "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
  danger:
    "bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/25",
  info:
    "bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/25",
  purple:
    "bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25",
};

export function StatusBadge({
  label,
  variant = "neutral",
}: {
  label: string;
  variant?: BadgeVariant;
}) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        BADGE_CLASSES[variant]
      )}
    >
      {label}
    </span>
  );
}

export function statusToVariant(status: string): BadgeVariant {
  switch (status) {
    case "PAID":
    case "OCCUPIED":
    case "ACTIVE":
    case "VERIFIED":
    case "FULLY_COMPLIANT":
    case "FULLY_COLLECTED":
    case "SETTLED":
    case "COMPLETED":
    case "RESOLVED":
    case "SUCCESS":
      return "success";
    case "DUE_TODAY":
    case "PARTIALLY_PAID":
    case "PARTIALLY_COLLECTED":
    case "NOTICE_PERIOD":
    case "NOTICE_SERVING":
    case "WITHIN_TOLERANCE":
    case "PENDING_VERIFICATION":
    case "PENDING_OWNER_APPROVAL":
    case "REFUND_PENDING":
    case "RESERVED":
    case "WARNING_ISSUED":
    case "IN_PROGRESS":
      return "warning";
    case "OVERDUE":
    case "INSUFFICIENT_NOTICE":
    case "NO_NOTICE":
    case "REJECTED":
    case "RECOVERY_PENDING":
    case "CRITICAL":
    case "TERMINATION_REQUESTED":
    case "FAILED":
    case "REVOKED":
    case "REVERSED":
      return "danger";
    case "UPCOMING":
    case "VACANT":
    case "ALLOCATED":
    case "OPEN":
    case "UPLOADED":
      return "info";
    case "UNDER_MAINTENANCE":
    case "OWNER_EXCEPTION":
    case "OWNER_APPROVED_EXCEPTION":
      return "purple";
    default:
      return "neutral";
  }
}

export function Card({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={clsx("surface-card p-5", className)}>{children}</div>;
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="surface-card flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 rounded-xl bg-[var(--bg-elevated)] p-3 text-[var(--text-secondary)]">
        {icon}
      </div>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-[var(--text-secondary)]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      className={clsx(
        "animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70",
        className
      )}
    />
  );
}
