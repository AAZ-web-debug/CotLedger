"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  BedDouble,
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Command,
  CreditCard,
  FileBarChart,
  FileText,
  FolderLock,
  Home,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Plus,
  PlusCircle,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  Wrench,
  X,
  Zap,
  MessageSquare,
} from "lucide-react";
import { CotLedgerMark } from "@/components/brand/cotledger-logo";
import {
  setThemePreference,
  useThemePreference,
  type ThemePref,
} from "@/components/theme-toggle";
import { notify } from "@/components/ui/feedback";
import {
  AuthContextUser,
  hasPermission,
  PERMISSIONS,
} from "@/server/authorization/permissions";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  visible?: (user: AuthContextUser) => boolean;
}

interface NavGroup {
  id: string;
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "overview",
    title: "Overview",
    items: [{ href: "/", label: "Dashboard", icon: Home }],
  },
  {
    id: "property",
    title: "Property",
    items: [
      { href: "/rooms", label: "Rooms & Cots", icon: BedDouble },
      { href: "/tenants", label: "Tenants", icon: Users },
      { href: "/onboarding", label: "Tenant Onboarding", icon: UserPlus },
    ],
  },
  {
    id: "finances",
    title: "Finances",
    items: [
      { href: "/rent-payments", label: "Rent & Payments", icon: CreditCard },
      { href: "/electricity", label: "Electricity Bills", icon: Zap },
      { href: "/deposits", label: "Security Deposits", icon: ShieldCheck },
      { href: "/outstanding", label: "Outstanding Dues", icon: Receipt },
      { href: "/expenses", label: "Expenses", icon: Wallet },
      { href: "/reports", label: "Financial Reports", icon: FileBarChart },
    ],
  },
  {
    id: "operations",
    title: "Operations",
    items: [
      { href: "/checkout", label: "Notice & Checkout", icon: ArrowRightLeft },
      { href: "/documents", label: "Documents & Verification", icon: FolderLock },
      {
        href: "/operations/complaints",
        label: "Complaints & Incidents",
        icon: AlertTriangle,
      },
      { href: "/operations/maintenance", label: "Maintenance", icon: Wrench },
      { href: "/operations/reminders", label: "Reminders", icon: MessageSquare },
    ],
  },
  {
    id: "administration",
    title: "Administration",
    items: [
      {
        href: "/admin/audit-logs",
        label: "Activity Logs",
        icon: Activity,
        visible: (u) => hasPermission(u, PERMISSIONS.VIEW_AUDIT_LOGS),
      },
      {
        href: "/admin/family",
        label: "Family Accounts",
        icon: UserCheck,
        visible: (u) => u.role === "OWNER",
      },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

const QUICK_ACTIONS = [
  {
    label: "Record Payment",
    subtitle: "Allocate rent, electricity, or deposit",
    href: "/rent-payments?action=record",
    icon: PlusCircle,
  },
  {
    label: "Onboard New Tenant",
    subtitle: "Guided 7-step cot allocation flow",
    href: "/onboarding",
    icon: UserPlus,
  },
  {
    label: "Enter Electricity Bill",
    subtitle: "Equal split across occupied cots",
    href: "/electricity?action=new",
    icon: Zap,
  },
  {
    label: "Record Property Expense",
    subtitle: "Log operating expenses & receipts",
    href: "/expenses?action=new",
    icon: Wallet,
  },
  {
    label: "Notice & Checkout",
    subtitle: "Record vacating notice or settlement",
    href: "/checkout",
    icon: ArrowRightLeft,
  },
];

// --- Persisted UI Preferences via useSyncExternalStore (hydration-safe) ---
const COLLAPSED_KEY = "cotledger-sidebar-collapsed";
const GROUPS_KEY = "cotledger-sidebar-groups";
const uiListeners = new Set<() => void>();

function subscribePrefs(cb: () => void) {
  uiListeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === COLLAPSED_KEY || e.key === GROUPS_KEY) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    uiListeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function getCollapsedSnapshot(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function setCollapsedPref(next: boolean) {
  try {
    localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
  } catch {}
  uiListeners.forEach((cb) => cb());
}

const DEFAULT_GROUPS_JSON = '["overview","property","finances"]';
function getGroupsSnapshot(): string {
  try {
    return localStorage.getItem(GROUPS_KEY) || DEFAULT_GROUPS_JSON;
  } catch {
    return DEFAULT_GROUPS_JSON;
  }
}

function toggleGroupPref(groupId: string) {
  try {
    const raw = localStorage.getItem(GROUPS_KEY) || DEFAULT_GROUPS_JSON;
    const parsed = JSON.parse(raw) as string[];
    const set = new Set(Array.isArray(parsed) ? parsed : ["overview"]);
    if (set.has(groupId)) {
      set.delete(groupId);
    } else {
      set.add(groupId);
    }
    localStorage.setItem(GROUPS_KEY, JSON.stringify([...set]));
  } catch {}
  uiListeners.forEach((cb) => cb());
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return "CL";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] || ""}${parts[parts.length - 1]![0] || ""}`.toUpperCase();
}

const CurrentUserContext = createContext<AuthContextUser | null>(null);

export function useCurrentUser(): AuthContextUser | null {
  return useContext(CurrentUserContext);
}

export function AppShell({
  user,
  appName = "CotLedger",
  tagline = "Every cot. Every tenant. Every payment.",
  propertyName = "Talegaon 2 BHK",
  children,
}: {
  user: AuthContextUser;
  appName?: string;
  tagline?: string;
  propertyName?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const themePref = useThemePreference();

  const collapsed = useSyncExternalStore(
    subscribePrefs,
    getCollapsedSnapshot,
    () => false
  );
  const storedGroupsRaw = useSyncExternalStore(
    subscribePrefs,
    getGroupsSnapshot,
    () => DEFAULT_GROUPS_JSON
  );

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [cmdResults, setCmdResults] = useState<
    Array<{ type: string; id: string; title: string; subtitle: string; href: string }>
  >([]);
  const [cmdSearching, setCmdSearching] = useState(false);
  const [cmdActiveIdx, setCmdActiveIdx] = useState(0);

  const [notifOpen, setNotifOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const [notifications, setNotifications] = useState<
    Array<{ id: string; title: string; message: string; actionUrl: string | null; isRead: boolean }>
  >([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const notifRef = useRef<HTMLDivElement>(null);
  const quickRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const cmdInputRef = useRef<HTMLInputElement>(null);

  // Determine which group contains active route so it's automatically open
  const activeGroupId = useMemo(() => {
    for (const g of NAV_GROUPS) {
      for (const item of g.items) {
        if (
          item.href === "/"
            ? pathname === "/"
            : pathname === item.href || pathname.startsWith(item.href + "/")
        ) {
          return g.id;
        }
      }
    }
    return "overview";
  }, [pathname]);

  const expandedGroups = useMemo(() => {
    const set = new Set<string>();
    try {
      const parsed = JSON.parse(storedGroupsRaw) as string[];
      if (Array.isArray(parsed)) parsed.forEach((id) => set.add(id));
    } catch {}
    set.add(activeGroupId);
    return set;
  }, [storedGroupsRaw, activeGroupId]);

  const visibleNavItems = useMemo(
    () =>
      NAV_GROUPS.flatMap((g) =>
        g.items
          .filter((i) => !i.visible || i.visible(user))
          .map((i) => ({ ...i, groupTitle: g.title }))
      ),
    [user]
  );

  // Fetch notifications on route change
  useEffect(() => {
    let active = true;
    Promise.resolve().then(async () => {
      try {
        const res = await fetch("/api/notifications");
        if (!res.ok || !active) return;
        const data = await res.json();
        if (active && data) {
          setNotifications(data.notifications || []);
          setUnreadCount(data.unreadCount || 0);
        }
      } catch {}
    });
    return () => {
      active = false;
    };
  }, [pathname]);

  // Global keyboard shortcut: Ctrl+K / Cmd+K for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((v) => !v);
        setNotifOpen(false);
        setQuickOpen(false);
        setProfileOpen(false);
      } else if (e.key === "Escape") {
        setCommandOpen(false);
        setNotifOpen(false);
        setQuickOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Outside click closes header popovers
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (quickRef.current && !quickRef.current.contains(target)) {
        setQuickOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  // Debounced search inside Command Palette
  useEffect(() => {
    if (!commandOpen) return;
    const q = cmdQuery.trim();
    if (q.length < 2) {
      return;
    }
    const timer = setTimeout(async () => {
      setCmdSearching(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const data = await res.json();
          setCmdResults(data?.results || []);
          setCmdActiveIdx(0);
        }
      } catch {
      } finally {
        setCmdSearching(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [cmdQuery, commandOpen]);

  // Focus command input when palette opens
  useEffect(() => {
    if (commandOpen) {
      const t = setTimeout(() => cmdInputRef.current?.focus(), 20);
      return () => clearTimeout(t);
    }
  }, [commandOpen]);

  async function handleLogout(allSessions = false) {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allSessions }),
      });
      router.push("/login");
      router.refresh();
    } catch {
      notify.error("Failed to sign out");
    }
  }

  async function markAllNotifsRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  }

  const breadcrumbs =
    pathname === "/"
      ? ["Dashboard"]
      : pathname
          .split("/")
          .filter(Boolean)
          .map((seg) =>
            seg.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
          );

  // Build Command Palette filtered items
  const commandList = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    const entries: Array<{
      key: string;
      title: string;
      subtitle: string;
      badge: string;
      href: string;
      external?: boolean;
    }> = [];

    if (q.length >= 2) {
      for (const r of cmdResults) {
        entries.push({
          key: `search-${r.type}-${r.id}`,
          title: r.title,
          subtitle: r.subtitle,
          badge: r.type,
          href: r.href,
          external: r.href.startsWith("/api/"),
        });
      }
    }

    for (const qa of QUICK_ACTIONS) {
      if (
        !q ||
        qa.label.toLowerCase().includes(q) ||
        qa.subtitle.toLowerCase().includes(q)
      ) {
        entries.push({
          key: `qa-${qa.href}`,
          title: qa.label,
          subtitle: qa.subtitle,
          badge: "Action",
          href: qa.href,
        });
      }
    }

    for (const nav of visibleNavItems) {
      if (
        !q ||
        nav.label.toLowerCase().includes(q) ||
        nav.groupTitle.toLowerCase().includes(q)
      ) {
        entries.push({
          key: `nav-${nav.href}`,
          title: nav.label,
          subtitle: `${nav.groupTitle} workspace`,
          badge: "Navigate",
          href: nav.href,
        });
      }
    }

    return entries.slice(0, 14);
  }, [cmdQuery, cmdResults, visibleNavItems]);

  function openCommandItem(item: (typeof commandList)[number]) {
    setCommandOpen(false);
    setCmdQuery("");
    setCmdResults([]);
    if (item.external) {
      window.open(item.href, "_blank");
    } else {
      router.push(item.href);
    }
  }

  const renderNavLinks = (isMobileDrawer = false, onNavigate?: () => void) => {
    const isCollapsedDesktop = collapsed && !isMobileDrawer;
    return (
      <nav
        aria-label="Primary"
        className="flex-1 space-y-2 overflow-y-auto px-2.5 py-3 no-scrollbar"
      >
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.visible || item.visible(user)
          );
          if (visibleItems.length === 0) return null;

          const isOpen = isCollapsedDesktop || expandedGroups.has(group.id);

          return (
            <div key={group.id} className="space-y-1">
              {!isCollapsedDesktop && (
                <button
                  type="button"
                  onClick={() => toggleGroupPref(group.id)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                >
                  <span>{group.title}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-200 ${
                      isOpen ? "rotate-0" : "-rotate-90"
                    }`}
                    aria-hidden="true"
                  />
                </button>
              )}

              {isOpen && (
                <ul className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const active =
                      item.href === "/"
                        ? pathname === "/"
                        : pathname === item.href ||
                          pathname.startsWith(item.href + "/");
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={onNavigate}
                          title={isCollapsedDesktop ? item.label : undefined}
                          aria-label={isCollapsedDesktop ? item.label : undefined}
                          className={`group relative flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium transition-all duration-150 ${
                            isCollapsedDesktop ? "justify-center px-0" : ""
                          } ${
                            active
                              ? "bg-[var(--accent-soft)] text-[var(--accent-ink)] ring-1 ring-[var(--accent-border)] shadow-xs"
                              : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/75 hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <Icon
                            className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                              active ? "text-[var(--accent-ink)]" : ""
                            }`}
                            aria-hidden="true"
                          />
                          {!isCollapsedDesktop && (
                            <span className="truncate">{item.label}</span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>
    );
  };

  return (
    <CurrentUserContext.Provider value={user}>
    <div className="flex min-h-dvh">
      {/* Desktop Floating Glass Sidebar */}
      <aside
        aria-label="Workspace navigation"
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-3 lg:my-3 lg:ml-3 lg:h-[calc(100dvh-1.5rem)] lg:rounded-2xl glass-sidebar transition-[width] duration-200 ease-out shrink-0 ${
          collapsed ? "w-[74px]" : "w-64"
        }`}
      >
        <div
          className={`flex h-16 items-center border-b border-[var(--glass-border)] ${
            collapsed ? "justify-center px-2" : "justify-between px-3.5"
          }`}
        >
          <Link
            href="/"
            className="flex items-center gap-2.5 overflow-hidden min-w-0"
            title={`${appName} — ${propertyName}`}
          >
            <CotLedgerMark size="sm" />
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                  {appName}
                </p>
                <p className="truncate text-[11px] text-[var(--text-secondary)]">
                  {propertyName}
                </p>
              </div>
            )}
          </Link>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsedPref(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={() => setCollapsedPref(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {renderNavLinks(false)}

        <div className="border-t border-[var(--glass-border)] p-2.5">
          <div
            className={`flex items-center gap-2.5 rounded-xl bg-[var(--glass-bg-subtle)] p-2 ${
              collapsed ? "justify-center" : ""
            }`}
          >
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1F1A71] text-xs font-semibold text-white"
              aria-hidden="true"
            >
              {initialsOf(user.fullName)}
            </span>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {user.fullName}
                </p>
                <p className="truncate text-[10px] text-[var(--text-secondary)]">
                  {user.role === "OWNER" ? "Property Owner" : "Family Member"}
                </p>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Glass Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-zinc-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="glass-elevated fixed inset-y-2 left-2 flex w-72 max-w-[86vw] flex-col rounded-2xl animate-cot-in">
            <div className="flex h-16 items-center justify-between border-b border-[var(--glass-border)] px-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <CotLedgerMark size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {appName}
                  </p>
                  <p className="truncate text-[11px] text-[var(--text-secondary)]">
                    {propertyName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {renderNavLinks(true, () => setMobileMenuOpen(false))}
            <div className="border-t border-[var(--glass-border)] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                <span>Theme</span>
                <div className="flex items-center gap-1">
                  {(["system", "light", "dark"] as ThemePref[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setThemePreference(t)}
                      className={`rounded-lg px-2 py-1 text-[11px] font-medium capitalize ${
                        themePref === t
                          ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                          : "hover:bg-[var(--bg-elevated)]"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void handleLogout(false);
                }}
                className="glass-button-secondary flex w-full items-center justify-center gap-2 py-2.5 text-xs font-medium text-[var(--danger-ink)]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-24 lg:pb-6">
        <header className="glass-header sticky top-0 z-30 flex h-16 items-center justify-between gap-2.5 px-3 sm:px-5 lg:px-7">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="glass-button-secondary inline-flex h-10 w-10 items-center justify-center lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <nav
              aria-label="Breadcrumb"
              className="hidden sm:flex items-center gap-1.5 text-xs text-[var(--text-secondary)] truncate"
            >
              <Link
                href="/"
                className="font-medium hover:text-[var(--text-primary)] transition"
              >
                {appName}
              </Link>
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={`${crumb}-${idx}`}>
                  <ChevronRight className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />
                  <span
                    className={
                      idx === breadcrumbs.length - 1
                        ? "truncate font-medium text-[var(--text-primary)]"
                        : "truncate"
                    }
                  >
                    {crumb}
                  </span>
                </React.Fragment>
              ))}
            </nav>
          </div>

          {/* Command Palette / Global Search Trigger */}
          <div className="flex-1 max-w-md min-w-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Search or jump to command (Ctrl+K)"
              className="glass-input flex h-10 w-full items-center justify-between gap-2 px-3 text-left text-xs sm:text-sm text-[var(--text-secondary)] hover:border-[var(--accent-border)]"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  Search tenant, cot (R1-B1), or jump...
                </span>
              </span>
              <kbd className="hidden md:inline-flex items-center gap-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                <Command className="h-2.5 w-2.5" aria-hidden="true" />K
              </kbd>
            </button>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Compact Quick Action Menu */}
            <div ref={quickRef} className="relative hidden sm:block">
              <button
                type="button"
                aria-label="Quick actions"
                aria-expanded={quickOpen}
                onClick={() => {
                  setQuickOpen((v) => !v);
                  setNotifOpen(false);
                  setProfileOpen(false);
                }}
                className="glass-button-primary inline-flex h-9 items-center gap-1.5 px-3 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden md:inline">Quick Action</span>
                <ChevronDown className="h-3 w-3 opacity-80" aria-hidden="true" />
              </button>

              {quickOpen && (
                <div className="glass-elevated absolute right-0 top-11 z-40 w-72 p-1.5 animate-cot-in">
                  <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Common Workflows
                  </p>
                  <div className="space-y-0.5">
                    {QUICK_ACTIONS.map((qa) => {
                      const QIcon = qa.icon;
                      return (
                        <button
                          key={qa.href}
                          type="button"
                          onClick={() => {
                            setQuickOpen(false);
                            router.push(qa.href);
                          }}
                          className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-[var(--accent-soft)]"
                        >
                          <QIcon
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-ink)]"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[var(--text-primary)]">
                              {qa.label}
                            </p>
                            <p className="text-[11px] text-[var(--text-secondary)]">
                              {qa.subtitle}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Notification Center */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setQuickOpen(false);
                  setProfileOpen(false);
                }}
                className="glass-button-secondary relative inline-flex h-9 w-9 items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#B81D1D] px-1 text-[10px] font-bold text-white shadow-sm">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="glass-elevated absolute right-0 top-11 z-40 w-80 max-w-[90vw] p-3 animate-cot-in">
                  <div className="mb-2 flex items-center justify-between border-b border-[var(--glass-border)] pb-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Notifications
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotifsRead}
                        className="text-xs font-medium text-[var(--accent-ink)] hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 space-y-1.5 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
                        All caught up — no unread alerts.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            if (n.actionUrl) router.push(n.actionUrl);
                          }}
                          className={`block w-full rounded-xl p-2.5 text-left text-xs transition hover:bg-[var(--bg-elevated)] ${
                            !n.isRead ? "bg-[var(--accent-soft)]" : ""
                          }`}
                        >
                          <p className="font-semibold text-[var(--text-primary)]">
                            {n.title}
                          </p>
                          <p className="mt-0.5 text-[var(--text-secondary)]">
                            {n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Menu (includes Theme Selector + Sign Out) */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                aria-label="Account menu"
                aria-expanded={profileOpen}
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setQuickOpen(false);
                  setNotifOpen(false);
                }}
                className="glass-button-secondary inline-flex h-9 items-center gap-2 pl-1.5 pr-2.5 text-xs font-medium"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#1F1A71] text-[10px] font-semibold text-white">
                  {initialsOf(user.fullName)}
                </span>
                <span className="hidden md:inline max-w-[110px] truncate text-[var(--text-primary)]">
                  {user.fullName}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
              </button>

              {profileOpen && (
                <div className="glass-elevated absolute right-0 top-11 z-40 w-64 p-2 animate-cot-in">
                  <div className="border-b border-[var(--glass-border)] px-2.5 py-2">
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {user.fullName}
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-secondary)]">
                      {user.email}
                    </p>
                    <span className="mt-1 inline-block rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-ink)]">
                      {user.role === "OWNER" ? "Owner" : "Family Member"}
                    </span>
                  </div>

                  {/* Embedded Theme Switcher */}
                  <div className="border-b border-[var(--glass-border)] px-2 py-2.5">
                    <p className="mb-1.5 px-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      Appearance
                    </p>
                    <div
                      role="group"
                      aria-label="Theme preference"
                      className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--glass-bg-subtle)] p-1"
                    >
                      {(
                        [
                          { id: "system", label: "Auto", Icon: Monitor },
                          { id: "light", label: "Light", Icon: Sun },
                          { id: "dark", label: "Dark", Icon: Moon },
                        ] as const
                      ).map(({ id, label, Icon }) => {
                        const active = themePref === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setThemePreference(id)}
                            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-medium transition ${
                              active
                                ? "bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs ring-1 ring-[var(--accent-border)]"
                                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            <Icon className="h-3 w-3" aria-hidden="true" />
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-0.5 pt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        router.push("/settings");
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                    >
                      <Settings className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                      Settings &amp; Security
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        void handleLogout(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--danger-ink)] hover:bg-[#B81D1D]/10"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      Sign out
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        void handleLogout(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                    >
                      Sign out of all devices
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main
          id="main-content"
          className="mx-auto w-full max-w-[1440px] flex-1 px-3.5 py-5 sm:px-6 lg:px-8 animate-cot-in"
        >
          {children}
        </main>
      </div>

      {/* Mobile Floating Glass Bottom Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="glass-elevated fixed inset-x-3 bottom-3 z-30 flex items-center justify-around rounded-2xl px-1.5 py-1.5 lg:hidden"
        style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}
      >
        {[
          { href: "/", label: "Home", Icon: Home },
          { href: "/rooms", label: "Cots", Icon: BedDouble },
          { href: "/rent-payments?action=record", label: "Pay", Icon: PlusCircle },
          { href: "/tenants", label: "Tenants", Icon: Users },
          { href: "/outstanding", label: "Dues", Icon: FileText },
        ].map(({ href, label, Icon }) => {
          const active = pathname === href.split("?")[0];
          return (
            <Link
              key={href}
              href={href}
              className={`flex min-h-[44px] min-w-[52px] flex-col items-center justify-center rounded-xl px-2 text-[11px] font-medium transition ${
                active
                  ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              <Icon className="h-4.5 w-4.5" aria-hidden="true" />
              <span className="mt-0.5">{label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Command Palette (Ctrl+K / Cmd+K) */}
      {commandOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[12vh]"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette and global search"
        >
          <div
            className="fixed inset-0 bg-zinc-950/60 backdrop-blur-xs"
            onClick={() => setCommandOpen(false)}
          />
          <div className="glass-elevated relative z-10 w-full max-w-xl overflow-hidden rounded-2xl animate-cot-in">
            <div className="flex items-center gap-2.5 border-b border-[var(--glass-border)] px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[var(--accent-ink)]" aria-hidden="true" />
              <input
                ref={cmdInputRef}
                type="search"
                value={cmdQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setCmdQuery(val);
                  if (val.trim().length < 2) setCmdResults([]);
                  setCmdActiveIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setCmdActiveIdx((i) =>
                      commandList.length === 0 ? 0 : (i + 1) % commandList.length
                    );
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setCmdActiveIdx((i) =>
                      commandList.length === 0
                        ? 0
                        : (i - 1 + commandList.length) % commandList.length
                    );
                  } else if (e.key === "Enter" && commandList[cmdActiveIdx]) {
                    e.preventDefault();
                    openCommandItem(commandList[cmdActiveIdx]!);
                  }
                }}
                placeholder="Type a tenant name, bed (R1-B1), receipt, or action..."
                className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
                aria-label="Command palette search"
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className="rounded-md border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]"
              >
                ESC
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {cmdSearching && (
                <p className="px-3 py-2 text-xs text-[var(--text-secondary)]">
                  Searching property records...
                </p>
              )}
              {commandList.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-[var(--text-secondary)]">
                  No matching tenants, cots, or workspaces found.
                </div>
              ) : (
                commandList.map((item, idx) => {
                  const selected = idx === cmdActiveIdx;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onMouseEnter={() => setCmdActiveIdx(idx)}
                      onClick={() => openCommandItem(item)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                        selected
                          ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                          : "hover:bg-[var(--bg-elevated)]/70"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Sparkles
                          className="h-3.5 w-3.5 shrink-0 text-[var(--accent-ink)] opacity-75"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                            {item.title}
                          </p>
                          <p className="truncate text-[11px] text-[var(--text-secondary)]">
                            {item.subtitle}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                          {item.badge}
                        </span>
                        <ArrowRight className="h-3 w-3 text-[var(--text-secondary)]" aria-hidden="true" />
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--glass-border)] px-4 py-2 text-[11px] text-[var(--text-secondary)]">
              <span>{tagline}</span>
              <span>↑↓ Navigate · ↵ Open</span>
            </div>
          </div>
        </div>
      )}
    </div>
    </CurrentUserContext.Provider>
  );
}
