import React from "react";
import { clsx } from "clsx";

interface CotLedgerLogoProps {
  size?: "sm" | "md" | "lg";
  showText?: boolean;
  appName?: string;
  tagline?: string;
  inverted?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: "h-8 w-8",
  md: "h-10 w-10",
  lg: "h-12 w-12",
} as const;

export function CotLedgerMark({
  size = "md",
  className,
}: {
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl shadow-[0_8px_22px_-6px_rgba(31,26,113,0.55),inset_0_1px_0_rgba(255,255,255,0.28)] ring-1 ring-white/20",
        SIZE_MAP[size],
        className
      )}
      style={{
        background:
          "linear-gradient(140deg, #352EB0 0%, #1F1A71 58%, #14104E 100%)",
      }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        className="h-[68%] w-[68%]"
        aria-hidden="true"
      >
        {/* Architectural roof/arch ledger frame */}
        <path
          d="M6.5 11.5C6.5 8.73858 8.73858 6.5 11.5 6.5H20.5C23.2614 6.5 25.5 8.73858 25.5 11.5V13.2"
          stroke="#E4E6FF"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        {/* Cot / platform deck */}
        <rect
          x="5.5"
          y="14.2"
          width="21"
          height="4.6"
          rx="2.3"
          fill="#FFFFFF"
          fillOpacity="0.96"
        />
        {/* Architectural cot pillars */}
        <path
          d="M8.5 18.8V25M23.5 18.8V25"
          stroke="#C7CCFF"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        {/* Ledger balance bar (emerald verification accent) */}
        <path
          d="M12.5 22.8H19.5"
          stroke="#34D399"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      <span
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/20 via-transparent to-transparent"
        aria-hidden="true"
      />
    </span>
  );
}

export function CotLedgerLogo({
  size = "md",
  showText = true,
  appName = "CotLedger",
  tagline = "Every cot. Every tenant. Every payment.",
  inverted = false,
  className,
}: CotLedgerLogoProps) {
  return (
    <div className={clsx("inline-flex items-center gap-3 min-w-0", className)}>
      <CotLedgerMark size={size} />
      {showText && (
        <div className="min-w-0">
          <p
            className={clsx(
              "truncate font-semibold tracking-tight",
              size === "lg" ? "text-lg" : "text-sm",
              inverted ? "text-white" : "text-[var(--text-primary)]"
            )}
          >
            {appName}
          </p>
          {tagline && (
            <p
              className={clsx(
                "truncate text-[11px]",
                inverted ? "text-white/70" : "text-[var(--text-secondary)]"
              )}
            >
              {tagline}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
