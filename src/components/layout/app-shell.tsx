"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  BedDouble,
  Bell,
  Building2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileBarChart,
  FileText,
  FolderLock,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  PlusCircle,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { AuthContextUser, hasPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { toast } from "sonner";

interface NavGroup {
  title: string;
  items: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible?: (user: AuthContextUser) => boolean;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Overview",
    items: [
      { href: "/", label: "Dashboard", icon: Home },
      { href: "/rooms", label: "Rooms & Cots", icon: BedDouble },
      { href: "/tenants", label: "Tenants", icon: Users },
    ],
  },
  {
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
    title: "Operations",
    items: [
      { href: "/onboarding", label: "Tenant Onboarding", icon: UserPlus },
      { href: "/checkout", label: "Notice & Checkout", icon: ArrowRightLeft },
      { href: "/documents", label: "Documents & Verification", icon: FolderLock },
      { href: "/operations/complaints", label: "Complaints & Incidents", icon: AlertTriangle },
      { href: "/operations/maintenance", label: "Maintenance", icon: Wrench },
      { href: "/operations/reminders", label: "Reminders", icon: MessageSquare },
    ],
  },
  {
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
      {
        href: "/settings",
        label: "Settings",
        icon: Settings,
      },
    ],
  },
];

export function AppShell({
  user,
  appName = "CotLedger",
  propertyName = "Talegaon 2 BHK",
  children,
}: {
  user: AuthContextUser;
  appName?: string;
  propertyName?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<
    Array<{ type: string; id: string; title: string; subtitle: string; href: string }>
  >([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<
    Array<{ id: string; title: string; message: string; actionUrl: string | null; isRead: boolean }>
  >([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setNotifications(data.notifications || []);
          setUnreadCount(data.unreadCount || 0);
        }
      })
      .catch(() => {});
  }, [pathname]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.results) setSearchResults(data.results);
        })
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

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
      toast.error("Failed to sign out");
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

  const breadcrumbs = pathname === "/"
    ? ["Dashboard"]
    : pathname
        .split("/")
        .filter(Boolean)
        .map((seg) => seg.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()));

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav aria-label="Primary" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {NAV_GROUPS.map((group) => {
        const visibleItems = group.items.filter(
          (item) => !item.visible || item.visible(user)
        );
        if (visibleItems.length === 0) return null;
        return (
          <div key={group.title}>
            {!collapsed && (
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {group.title}
              </p>
            )}
            <ul className="space-y-0.5">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname === item.href || pathname.startsWith(item.href + "/");
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      title={collapsed ? item.label : undefined}
                      className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-medium transition ${
                        active
                          ? "bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-dvh bg-[var(--bg-app)]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-dvh border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-all duration-200 ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[var(--border-subtle)] px-3.5">
          <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {appName}
                </p>
                <p className="truncate text-[11px] text-[var(--text-secondary)]">
                  {propertyName}
                </p>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
        {renderNavLinks()}
        {!collapsed && (
          <div className="border-t border-[var(--border-subtle)] p-3">
            <div className="rounded-xl bg-[var(--bg-elevated)] px-3 py-2.5">
              <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {user.fullName}
              </p>
              <p className="truncate text-[11px] text-[var(--text-secondary)]">
                {user.role === "OWNER" ? "Property Owner" : "Family Member"}
              </p>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-[var(--border-subtle)] px-4">
              <span className="font-semibold text-[var(--text-primary)]">{appName}</span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-2 text-[var(--text-secondary)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {renderNavLinks(() => setMobileMenuOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-card)]/90 px-4 backdrop-blur-md lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-primary)] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <span>{appName}</span>
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={idx}>
                  <span>/</span>
                  <span
                    className={
                      idx === breadcrumbs.length - 1
                        ? "font-medium text-[var(--text-primary)]"
                        : ""
                    }
                  >
                    {crumb}
                  </span>
                </React.Fragment>
              ))}
            </nav>
          </div>

          {/* Global Search */}
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Global search tenants, beds, or receipts"
              placeholder="Search tenant, bed (R1-B1), phone, receipt..."
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                if (val.trim().length < 2) setSearchResults([]);
              }}
              className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
            />
            {searchResults.length > 0 && (
              <div className="absolute left-0 right-0 top-11 z-40 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 shadow-lg">
                {searchResults.map((res) => (
                  <button
                    key={`${res.type}-${res.id}`}
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSearchResults([]);
                      if (res.href.startsWith("/api/")) {
                        window.open(res.href, "_blank");
                      } else {
                        router.push(res.href);
                      }
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-[var(--bg-elevated)]"
                  >
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">{res.title}</p>
                      <p className="text-xs text-[var(--text-secondary)]">{res.subtitle}</p>
                    </div>
                    <span className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                      {res.type}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle compact />

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-11 z-40 w-80 max-w-[90vw] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Notifications
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotifsRead}
                        className="text-xs font-medium text-blue-600 hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 space-y-1.5 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-4 text-center text-xs text-[var(--text-secondary)]">
                        No alerts right now.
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
                            !n.isRead ? "bg-blue-500/8" : ""
                          }`}
                        >
                          <p className="font-semibold text-[var(--text-primary)]">{n.title}</p>
                          <p className="mt-0.5 text-[var(--text-secondary)]">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <Link
              href="/rent-payments?action=record"
              className="hidden sm:inline-flex items-center gap-1.5 btn-primary px-3.5 py-2 text-xs font-semibold"
            >
              <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Record Payment
            </Link>

            <button
              type="button"
              onClick={() => handleLogout(false)}
              title="Sign out"
              aria-label="Sign out"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Quick Action Bar */}
      <nav
        aria-label="Mobile quick actions"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-[var(--border-subtle)] bg-[var(--bg-card)]/95 px-2 py-1.5 backdrop-blur-md lg:hidden"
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
              className={`flex min-h-[44px] min-w-[48px] flex-col items-center justify-center rounded-xl px-2 text-[11px] font-medium ${
                active
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
