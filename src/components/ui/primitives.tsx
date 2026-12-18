"use client";

import React, { useId, useState } from "react";
import { clsx } from "clsx";
import { HelpCircle } from "lucide-react";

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
  return (
    <span className={clsx("tabular-nums", className)}>
      {prefix}
      {formatted}
    </span>
  );
}

export type BadgeVariant =
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "purple";

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral:
    "bg-slate-500/12 text-slate-700 dark:bg-zinc-400/15 dark:text-zinc-200 border-slate-500/20 dark:border-zinc-400/25",
  success:
    "bg-[#08704F]/12 text-[#08704F] dark:bg-emerald-500/18 dark:text-emerald-300 border-[#08704F]/25 dark:border-emerald-400/30",
  warning:
    "bg-amber-500/12 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300 border-amber-500/25 dark:border-amber-400/30",
  danger:
    "bg-[#B81D1D]/12 text-[#B81D1D] dark:bg-red-500/18 dark:text-red-300 border-[#B81D1D]/25 dark:border-red-400/30",
  info:
    "bg-[#1F1A71]/10 text-[#1F1A71] dark:bg-indigo-400/18 dark:text-indigo-200 border-[#1F1A71]/22 dark:border-indigo-300/30",
  purple:
    "bg-violet-500/12 text-violet-800 dark:bg-violet-400/18 dark:text-violet-200 border-violet-500/25 dark:border-violet-400/30",
};

const BADGE_DOT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-slate-400 dark:bg-zinc-400",
  success: "bg-[#08704F] dark:bg-emerald-400",
  warning: "bg-amber-500 dark:bg-amber-400",
  danger: "bg-[#B81D1D] dark:bg-red-400",
  info: "bg-[#1F1A71] dark:bg-indigo-300",
  purple: "bg-violet-600 dark:bg-violet-400",
};

export function StatusBadge({
  label,
  variant = "neutral",
  dot = true,
  className,
}: {
  label: string;
  variant?: BadgeVariant;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap backdrop-blur-xs",
        BADGE_CLASSES[variant],
        className
      )}
    >
      {dot && (
        <span
          className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", BADGE_DOT_CLASSES[variant])}
          aria-hidden="true"
        />
      )}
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

export function GlassCard({
  children,
  className,
  elevated = false,
}: {
  children: React.ReactNode;
  className?: string;
  elevated?: boolean;
}) {
  return (
    <div className={clsx(elevated ? "glass-elevated p-5" : "glass-panel p-5", className)}>
      {children}
    </div>
  );
}

// Keep Card export for backward compatibility across modules
export function Card({
  children,
  className,
  elevated = false,
}: {
  children: React.ReactNode;
  className?: string;
  elevated?: boolean;
}) {
  return (
    <GlassCard elevated={elevated} className={className}>
      {children}
    </GlassCard>
  );
}

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  actions,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--accent-ink)]">
            {eyebrow}
          </p>
        )}
        <h1 className="heading-page text-[var(--text-primary)]">{title}</h1>
        {subtitle && (
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--text-secondary)]">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}

export function SectionHeader({
  title,
  subtitle,
  actions,
  className,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div>
        <h2 className="heading-section text-[var(--text-primary)]">{title}</h2>
        {subtitle && (
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function MetricCard({
  label,
  value,
  subtext,
  icon,
  tone = "neutral",
  featured = false,
  tooltip,
  href,
}: {
  label: string;
  value: React.ReactNode;
  subtext?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: "neutral" | "brand" | "success" | "warning" | "danger";
  featured?: boolean;
  tooltip?: string;
  href?: string;
}) {
  const toneRing: Record<typeof tone, string> = {
    neutral: "",
    brand: "border-[var(--accent-border)]",
    success: "border-[#08704F]/25 dark:border-emerald-500/25",
    warning: "border-amber-500/25",
    danger: "border-[#B81D1D]/25 dark:border-red-500/25",
  };
  const iconWrap: Record<typeof tone, string> = {
    neutral: "bg-[var(--bg-elevated)] text-[var(--text-secondary)]",
    brand: "bg-[#1F1A71]/10 text-[#1F1A71] dark:bg-indigo-400/15 dark:text-indigo-200",
    success: "bg-[#08704F]/12 text-[#08704F] dark:bg-emerald-500/15 dark:text-emerald-300",
    warning: "bg-amber-500/12 text-amber-700 dark:text-amber-300",
    danger: "bg-[#B81D1D]/12 text-[#B81D1D] dark:bg-red-500/15 dark:text-red-300",
  };

  const inner = (
    <div
      className={clsx(
        "relative overflow-hidden rounded-2xl transition-all duration-200",
        featured ? "glass-elevated p-5 sm:p-6" : "glass-panel p-4 sm:p-5",
        toneRing[tone],
        href && "hover:-translate-y-0.5 hover:border-[var(--accent-border)]"
      )}
    >
      {featured && (
        <div
          className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-[#1F1A71]/12 blur-2xl dark:bg-indigo-500/15"
          aria-hidden="true"
        />
      )}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <p className="text-xs font-medium text-[var(--text-secondary)]">{label}</p>
          {tooltip && <InfoHint text={tooltip} />}
        </div>
        {icon && (
          <div className={clsx("rounded-xl p-2 shrink-0", iconWrap[tone])}>
            {icon}
          </div>
        )}
      </div>
      <div
        className={clsx(
          "mt-2 tabular-nums text-[var(--text-primary)]",
          featured ? "metric-hero" : "text-2xl font-semibold tracking-tight"
        )}
      >
        {value}
      </div>
      {subtext && (
        <div className="mt-1.5 text-xs text-[var(--text-secondary)]">{subtext}</div>
      )}
    </div>
  );

  if (href) {
    return (
      <a href={href} className="block focus:outline-none">
        {inner}
      </a>
    );
  }
  return inner;
}

export function InfoHint({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        aria-label="More information"
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onBlur={() => setOpen(false)}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {open && (
        <span
          id={tipId}
          role="tooltip"
          className="glass-elevated absolute bottom-full left-1/2 z-50 mb-2 w-60 -translate-x-1/2 rounded-xl px-3 py-2 text-[11px] leading-relaxed text-[var(--text-primary)] shadow-xl"
        >
          {text}
        </span>
      )}
    </span>
  );
}

export function GlassTabs<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel = "Section tabs",
  className,
}: {
  tabs: Array<{ id: T; label: string; count?: number }>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={clsx(
        "no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-1 backdrop-blur-md",
        className
      )}
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={clsx(
              "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all duration-150",
              active
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm ring-1 ring-[var(--accent-border)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            <span>{tab.label}</span>
            {typeof tab.count === "number" && (
              <span
                className={clsx(
                  "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                    : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                )}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function TimelineList({
  items,
}: {
  items: Array<{
    id: string;
    title: string;
    subtitle?: string;
    timestamp: string;
    badge?: { label: string; variant?: BadgeVariant };
    tone?: "neutral" | "success" | "warning" | "danger" | "brand";
  }>;
}) {
  const dotColor: Record<string, string> = {
    neutral: "bg-slate-400 dark:bg-zinc-500",
    success: "bg-[#08704F] dark:bg-emerald-400",
    warning: "bg-amber-500",
    danger: "bg-[#B81D1D] dark:bg-red-400",
    brand: "bg-[#1F1A71] dark:bg-indigo-300",
  };
  return (
    <ol className="relative space-y-4 pl-5 before:absolute before:bottom-2 before:left-[6.5px] before:top-2 before:w-px before:bg-[var(--border-subtle)]">
      {items.map((item) => (
        <li key={item.id} className="relative">
          <span
            className={clsx(
              "absolute -left-5 top-1.5 h-3 w-3 rounded-full ring-4 ring-[var(--bg-app)]",
              dotColor[item.tone || "neutral"]
            )}
            aria-hidden="true"
          />
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[var(--text-primary)]">{item.title}</p>
              {item.subtitle && (
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{item.subtitle}</p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {item.badge && (
                <StatusBadge label={item.badge.label} variant={item.badge.variant} />
              )}
              <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                {item.timestamp}
              </span>
            </div>
          </div>
        </li>
      ))}
    </ol>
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
    <div className="glass-panel flex flex-col items-center justify-center px-6 py-12 text-center animate-cot-in">
      <div className="relative mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)] shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]">
        {icon}
      </div>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
        {description}
      </p>
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      className={clsx(
        "animate-pulse rounded-2xl bg-[var(--bg-elevated)]/80 border border-[var(--glass-border)]",
        className
      )}
    />
  );
}
