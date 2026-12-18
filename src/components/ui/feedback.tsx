"use client";

import React from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";

type ToastAction = { label: string; onClick: () => void };

export const notify = {
  success(title: string, description?: string, action?: ToastAction) {
    toast.success(title, {
      id: `ok:${title}`,
      description,
      duration: 3800,
      action,
    });
  },
  error(title: string, description?: string, action?: ToastAction) {
    toast.error(title, {
      id: `err:${title}`,
      description,
      duration: 6500,
      action,
    });
  },
  warning(title: string, description?: string, action?: ToastAction) {
    toast.warning(title, {
      id: `warn:${title}`,
      description,
      duration: 5000,
      action,
    });
  },
  info(title: string, description?: string, action?: ToastAction) {
    toast.info(title, {
      id: `info:${title}`,
      description,
      duration: 4200,
      action,
    });
  },
};

export function InlineFieldError({
  id,
  message,
}: {
  id?: string;
  message?: string | null;
}) {
  if (!message) return null;
  return (
    <p
      id={id}
      role="alert"
      className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[var(--danger-ink)] animate-cot-in"
    >
      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

export function FormErrorSummary({
  title = "Please review the highlighted fields before continuing",
  errors,
  onFocusField,
}: {
  title?: string;
  errors: Array<{ field: string; label: string; message: string }>;
  onFocusField?: (field: string) => void;
}) {
  if (errors.length === 0) return null;
  return (
    <div
      role="alert"
      aria-live="polite"
      className="rounded-2xl border border-[#B81D1D]/35 bg-[#B81D1D]/10 p-4 text-xs text-[var(--danger-ink)] animate-cot-in"
    >
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="space-y-1.5 min-w-0">
          <p className="font-semibold text-[var(--text-primary)]">{title}</p>
          <ul className="space-y-1">
            {errors.map((err) => (
              <li key={`${err.field}-${err.message}`}>
                {onFocusField ? (
                  <button
                    type="button"
                    onClick={() => onFocusField(err.field)}
                    className="text-left underline decoration-dotted hover:decoration-solid"
                  >
                    <strong>{err.label}:</strong> {err.message}
                  </button>
                ) : (
                  <span>
                    <strong>{err.label}:</strong> {err.message}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function ErrorState({
  title = "Unable to load this section",
  message,
  onRetry,
  action,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  action?: React.ReactNode;
}) {
  return (
    <div
      role="alert"
      className="glass-panel flex flex-col items-center justify-center px-6 py-10 text-center animate-cot-in"
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#B81D1D]/30 bg-[#B81D1D]/12 text-[var(--danger-ink)]">
        <AlertTriangle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
        {message}
      </p>
      {(onRetry || action) && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="glass-button-secondary inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-medium"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}

export function InlineBanner({
  tone = "info",
  title,
  description,
  action,
}: {
  tone?: "success" | "warning" | "danger" | "info";
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  const styles = {
    success: {
      wrap: "border-[#08704F]/30 bg-[#08704F]/10 text-[var(--success-ink)]",
      Icon: CheckCircle2,
    },
    warning: {
      wrap: "border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300",
      Icon: AlertTriangle,
    },
    danger: {
      wrap: "border-[#B81D1D]/30 bg-[#B81D1D]/10 text-[var(--danger-ink)]",
      Icon: ShieldAlert,
    },
    info: {
      wrap: "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]",
      Icon: Info,
    },
  }[tone];

  const Icon = styles.Icon;

  return (
    <div
      className={`flex flex-col gap-2.5 rounded-2xl border p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between ${styles.wrap}`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold text-[var(--text-primary)]">{title}</p>
          {description && (
            <p className="mt-0.5 text-[var(--text-secondary)]">{description}</p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
