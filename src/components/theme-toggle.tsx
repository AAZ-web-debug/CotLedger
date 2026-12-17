"use client";

import React, { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

type ThemePref = "system" | "light" | "dark";

const THEME_KEY = "cotledger-color-scheme";
const listeners = new Set<() => void>();

function subscribeTheme(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function getThemeSnapshot(): ThemePref {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {}
  return "system";
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const pref = useSyncExternalStore<ThemePref>(
    subscribeTheme,
    getThemeSnapshot,
    () => "system"
  );

  function applyTheme(next: ThemePref) {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (next === "system") {
      try {
        localStorage.removeItem(THEME_KEY);
      } catch {}
      if (meta) meta.setAttribute("content", "light dark");
    } else {
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {}
      if (meta) meta.setAttribute("content", next);
    }
    listeners.forEach((cb) => cb());
  }

  if (compact) {
    const cycle = () => {
      const order: ThemePref[] = ["system", "light", "dark"];
      const next = order[(order.indexOf(pref) + 1) % order.length]!;
      applyTheme(next);
    };
    return (
      <button
        type="button"
        onClick={cycle}
        aria-label={`Theme: ${pref}. Click to switch theme`}
        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
      >
        {pref === "dark" ? (
          <Moon className="h-4 w-4" aria-hidden="true" />
        ) : pref === "light" ? (
          <Sun className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Monitor className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label="Color theme"
      className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1"
    >
      {(
        [
          { id: "system", label: "System", Icon: Monitor },
          { id: "light", label: "Light", Icon: Sun },
          { id: "dark", label: "Dark", Icon: Moon },
        ] as const
      ).map(({ id, label, Icon }) => {
        const active = pref === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => applyTheme(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              active
                ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
