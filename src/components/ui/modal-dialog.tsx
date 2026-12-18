"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, ShieldAlert, X } from "lucide-react";

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = "w-full max-w-xl",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
      className={maxWidthClass}
    >
      <div className="flex items-start justify-between gap-4 border-b border-[var(--glass-border)] px-5 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="truncate text-base font-semibold text-[var(--text-primary)]">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="max-h-[calc(100dvh-9rem)] overflow-y-auto px-5 py-4">
        {children}
      </div>
    </dialog>
  );
}

export function SideDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="fixed inset-0 bg-zinc-950/55 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="glass-elevated relative z-10 flex h-dvh w-full max-w-lg flex-col rounded-none border-y-0 border-r-0 sm:m-3 sm:h-[calc(100dvh-1.5rem)] sm:rounded-2xl sm:border animate-cot-in">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--glass-border)] px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="truncate text-base font-semibold text-[var(--text-primary)]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 overscroll-contain">
          {children}
        </div>
        {footer && (
          <div className="border-t border-[var(--glass-border)] px-5 py-3.5">
            {footer}
          </div>
        )}
      </aside>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  consequences,
  confirmLabel = "Confirm",
  destructive = false,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  consequences?: string[];
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
}) {
  return (
    <ModalDialog open={open} onClose={onClose} title={title} maxWidthClass="w-full max-w-md">
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              destructive
                ? "bg-[#B81D1D]/12 text-[var(--danger-ink)]"
                : "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
            }`}
          >
            <AlertTriangle className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{message}</p>
        </div>

        {consequences && consequences.length > 0 && (
          <ul className="space-y-1.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-xs text-[var(--text-secondary)]">
            {consequences.map((c) => (
              <li key={c} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
                <span>{c}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            autoFocus
            onClick={onClose}
            disabled={loading}
            className="glass-button-secondary px-4 py-2 text-sm font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={
              destructive
                ? "glass-button-danger px-4 py-2 text-sm font-semibold disabled:opacity-50"
                : "glass-button-primary px-4 py-2 text-sm font-semibold disabled:opacity-50"
            }
          >
            {loading ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}

export function DestructiveConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  subtitle,
  details,
  warningText,
  requireTypedPhrase,
  confirmLabel = "Delete Permanently",
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  subtitle?: string;
  details: Array<{ label: string; value: string }>;
  warningText: string;
  requireTypedPhrase?: string;
  confirmLabel?: string;
  loading?: boolean;
}) {
  const [typed, setTyped] = useState("");
  const inputId = useId();
  const isUnlocked =
    !requireTypedPhrase ||
    typed.trim().toUpperCase() === requireTypedPhrase.trim().toUpperCase();

  const handleClose = () => {
    setTyped("");
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      onClose={handleClose}
      title={title}
      subtitle={subtitle}
      maxWidthClass="w-full max-w-lg"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#B81D1D]/35 bg-[#B81D1D]/10 p-3.5 text-xs text-[var(--danger-ink)]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="leading-relaxed text-[var(--text-primary)]">{warningText}</p>
        </div>

        <dl className="grid grid-cols-1 gap-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-4 text-xs sm:grid-cols-2">
          {details.map((d) => (
            <div key={d.label}>
              <dt className="text-[11px] text-[var(--text-secondary)]">{d.label}</dt>
              <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">{d.value}</dd>
            </div>
          ))}
        </dl>

        {requireTypedPhrase && (
          <div>
            <label htmlFor={inputId} className="mb-1.5 block text-xs font-medium">
              Type <strong className="font-mono text-[var(--danger-ink)]">{requireTypedPhrase}</strong> to confirm *
            </label>
            <input
              id={inputId}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={requireTypedPhrase}
              className="glass-input h-10 w-full px-3 text-sm font-mono"
            />
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={handleClose}
            disabled={loading}
            className="glass-button-secondary px-4 py-2 text-sm font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!isUnlocked || loading}
            onClick={() => {
              onConfirm();
            }}
            className="glass-button-danger px-4 py-2 text-sm font-semibold disabled:opacity-45"
          >
            {loading ? "Deleting..." : confirmLabel}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}

export function ReasonPromptDialog({
  open,
  onClose,
  onSubmit,
  title,
  subtitle,
  fieldLabel,
  placeholder,
  confirmLabel = "Confirm",
  minLength = 5,
  required = true,
  destructive = false,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (value: string) => void;
  title: string;
  subtitle?: string;
  fieldLabel: string;
  placeholder?: string;
  confirmLabel?: string;
  minLength?: number;
  required?: boolean;
  destructive?: boolean;
  loading?: boolean;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  const handleClose = () => {
    setValue("");
    setError(null);
    onClose();
  };

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = value.trim();
    if (required && trimmed.length < minLength) {
      setError(`Please enter at least ${minLength} characters.`);
      return;
    }
    setError(null);
    onSubmit(trimmed);
  }

  return (
    <ModalDialog
      open={open}
      onClose={handleClose}
      title={title}
      subtitle={subtitle}
      maxWidthClass="w-full max-w-md"
    >
      <form noValidate onSubmit={handleFormSubmit} className="space-y-4">
        <div>
          <label htmlFor={inputId} className="mb-1.5 block text-xs font-medium">
            {fieldLabel} {required && "*"}
          </label>
          <textarea
            id={inputId}
            rows={3}
            autoFocus
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            placeholder={placeholder}
            aria-invalid={Boolean(error)}
            className={`glass-input w-full p-3 text-sm ${
              error ? "!border-[#B81D1D]" : ""
            }`}
          />
          {error && (
            <p role="alert" className="mt-1.5 text-[11px] font-medium text-[var(--danger-ink)]">
              {error}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            disabled={loading}
            className="glass-button-secondary px-4 py-2 text-sm"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className={
              destructive
                ? "glass-button-danger px-4 py-2 text-sm font-semibold disabled:opacity-50"
                : "glass-button-primary px-4 py-2 text-sm font-semibold disabled:opacity-50"
            }
          >
            {loading ? "Saving..." : confirmLabel}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
