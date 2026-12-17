"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Search, Upload, UserPlus, Users } from "lucide-react";
import {
  Card,
  EmptyState,
  MoneyText,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { rupeesToPaise } from "@/lib/money/paise";
import { toast } from "sonner";

interface TenantListRow {
  tenancyId: string;
  tenantId: string;
  tenantCode: string;
  fullLegalName: string;
  mobileNumber: string;
  companyName: string | null;
  status: string;
  bedCode: string;
  roomName: string;
  joiningDate: string;
  minimumStayCompletionDate: string;
  nextRentDueDate: string | null;
  grossOutstandingPaise: number;
  availableDepositPaise: number;
  pendingDepositPaise: number;
  documentCount: number;
}

export default function TenantsPage() {
  const [tab, setTab] = useState<"ACTIVE" | "NOTICE" | "UPCOMING" | "VACATED" | "ARCHIVED">("ACTIVE");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<TenantListRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Opening Balance Migration Modal
  const [migrateOpen, setMigrateOpen] = useState(false);
  const [vacantBeds, setVacantBeds] = useState<Array<{ id: string; code: string; roomName: string }>>([]);
  const [migName, setMigName] = useState("");
  const [migPhone, setMigPhone] = useState("");
  const [migAddr, setMigAddr] = useState("");
  const [migBedId, setMigBedId] = useState("");
  const [migJoinDate, setMigJoinDate] = useState(todayIST());
  const [migCommenceDate, setMigCommenceDate] = useState(todayIST());
  const [migLastPaidEnd, setMigLastPaidEnd] = useState("");
  const [migDeposit, setMigDeposit] = useState("5000");
  const [migRentArrears, setMigRentArrears] = useState("0");
  const [migElecArrears, setMigElecArrears] = useState("0");
  const [migAdvance, setMigAdvance] = useState("0");
  const [migSubmitting, setMigSubmitting] = useState(false);

  async function loadTenants() {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/tenants?tab=${tab}&q=${encodeURIComponent(q)}`
      );
      if (!res.ok) throw new Error();
      const json = await res.json();
      setRows(json.tenants || []);
    } catch {
      toast.error("Failed to load tenant directory");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(loadTenants, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, q]);

  async function openMigrateDialog() {
    setMigrateOpen(true);
    const res = await fetch("/api/rooms");
    if (res.ok) {
      const data = await res.json();
      const free = (data.beds || []).filter((b: { rawBedStatus: string }) => b.rawBedStatus === "VACANT");
      setVacantBeds(free);
      setMigBedId(free[0]?.id || "");
    }
  }

  async function handleMigrateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMigSubmitting(true);
    try {
      const res = await fetch("/api/tenants/migrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullLegalName: migName,
          mobileNumber: migPhone,
          permanentAddress: migAddr,
          bedId: migBedId,
          originalJoiningDate: migJoinDate,
          billingCommencementDate: migCommenceDate,
          lastPaidCycleEndDate: migLastPaidEnd || null,
          depositHeldPaise: rupeesToPaise(migDeposit || "0"),
          previousRentArrearsPaise: rupeesToPaise(migRentArrears || "0"),
          previousElectricityArrearsPaise: rupeesToPaise(migElecArrears || "0"),
          otherChargesPaise: 0,
          advanceCreditPaise: rupeesToPaise(migAdvance || "0"),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success(`Migrated ${migName} with opening balance`);
      setMigrateOpen(false);
      loadTenants();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Migration failed");
    } finally {
      setMigSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tenants"
        subtitle="Manage active residents, notice-serving tenants, upcoming arrivals, and vacated history"
        actions={
          <>
            <button
              type="button"
              onClick={openMigrateDialog}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-elevated)]"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Migrate Existing Tenant
            </button>
            <Link
              href="/onboarding"
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              New Tenant Onboarding
            </Link>
          </>
        }
      />

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "ACTIVE", label: "Active Tenants" },
                { id: "NOTICE", label: "Serving Notice" },
                { id: "UPCOMING", label: "Upcoming / Drafts" },
                { id: "VACATED", label: "Vacated" },
                { id: "ARCHIVED", label: "Archived" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  tab === t.id
                    ? "bg-blue-600 text-white"
                    : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <search className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search tenants"
              placeholder="Name, phone, company, bed, ID..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-9 pr-3 text-sm"
            />
          </search>
        </div>
      </Card>

      {loading ? (
        <div className="space-y-3">
          <SkeletonBlock className="h-14" />
          <SkeletonBlock className="h-14" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No tenants found"
          description="Onboard a new tenant or migrate an existing resident with opening balances."
          action={
            <Link href="/onboarding" className="btn-primary px-4 py-2 text-xs font-semibold">
              Start Onboarding
            </Link>
          }
        />
      ) : (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-xs text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Tenant</th>
                  <th scope="col" className="px-4 py-3 font-medium">Cot</th>
                  <th scope="col" className="px-4 py-3 font-medium">Joined</th>
                  <th scope="col" className="px-4 py-3 font-medium">Next Due</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Outstanding</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Deposit Held</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {rows.map((row) => (
                  <tr key={row.tenancyId} className="hover:bg-[var(--bg-elevated)]/40">
                    <td className="px-4 py-3">
                      <Link
                        href={`/tenants/${row.tenancyId}`}
                        className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {row.fullLegalName}
                      </Link>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {row.tenantCode} • {row.mobileNumber}
                        {row.companyName ? ` • ${row.companyName}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">{row.bedCode}</td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {formatIndianDate(row.joiningDate)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {row.nextRentDueDate ? formatIndianDate(row.nextRentDueDate) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right font-medium">
                      <MoneyText
                        paise={row.grossOutstandingPaise}
                        className={
                          row.grossOutstandingPaise > 0
                            ? "text-amber-600 dark:text-amber-400"
                            : ""
                        }
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <MoneyText paise={row.availableDepositPaise} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        label={row.status.replace(/_/g, " ")}
                        variant={statusToVariant(row.status)}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/tenants/${row.tenancyId}`}
                        className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Open Profile
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Opening Balance Migration Dialog */}
      <ModalDialog
        open={migrateOpen}
        onClose={() => setMigrateOpen(false)}
        title="Migrate Existing Tenant (Opening Balances)"
        subtitle="Preserves original joining date for rent cycle & lock-in without creating retroactive historical charges"
        maxWidthClass="w-full max-w-2xl"
      >
        <form onSubmit={handleMigrateSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="mig-name" className="mb-1 block text-xs font-medium">Full Legal Name *</label>
              <input id="mig-name" required value={migName} onChange={(e) => setMigName(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="mig-phone" className="mb-1 block text-xs font-medium">Mobile Number *</label>
              <input id="mig-phone" required inputMode="numeric" value={migPhone} onChange={(e) => setMigPhone(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="mig-addr" className="mb-1 block text-xs font-medium">Permanent Address *</label>
              <input id="mig-addr" required value={migAddr} onChange={(e) => setMigAddr(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="mig-bed" className="mb-1 block text-xs font-medium">Existing Cot *</label>
              <select id="mig-bed" required value={migBedId} onChange={(e) => setMigBedId(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
                {vacantBeds.map((b) => (
                  <option key={b.id} value={b.id}>{b.roomName} — {b.code}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="mig-join" className="mb-1 block text-xs font-medium">Original Joining Date *</label>
              <input id="mig-join" type="date" required value={migJoinDate} onChange={(e) => setMigJoinDate(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="mig-comm" className="mb-1 block text-xs font-medium">Billing Commencement Date *</label>
              <input id="mig-comm" type="date" required value={migCommenceDate} onChange={(e) => setMigCommenceDate(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="mig-last" className="mb-1 block text-xs font-medium">Last Paid Cycle End Date (optional)</label>
              <input id="mig-last" type="date" value={migLastPaidEnd} onChange={(e) => setMigLastPaidEnd(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label htmlFor="mig-dep" className="mb-1 block text-xs font-medium">Deposit Currently Held (₹)</label>
              <input id="mig-dep" inputMode="decimal" value={migDeposit} onChange={(e) => setMigDeposit(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm tabular-nums" />
            </div>
            <div>
              <label htmlFor="mig-rent" className="mb-1 block text-xs font-medium">Previous Rent Arrears (₹)</label>
              <input id="mig-rent" inputMode="decimal" value={migRentArrears} onChange={(e) => setMigRentArrears(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm tabular-nums" />
            </div>
            <div>
              <label htmlFor="mig-elec" className="mb-1 block text-xs font-medium">Previous Electricity Arrears (₹)</label>
              <input id="mig-elec" inputMode="decimal" value={migElecArrears} onChange={(e) => setMigElecArrears(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm tabular-nums" />
            </div>
            <div>
              <label htmlFor="mig-adv" className="mb-1 block text-xs font-medium">Opening Advance Credit (₹)</label>
              <input id="mig-adv" inputMode="decimal" value={migAdvance} onChange={(e) => setMigAdvance(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm tabular-nums" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMigrateOpen(false)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={migSubmitting || !migBedId} className="btn-primary px-4 py-2 text-sm font-semibold">
              {migSubmitting ? "Migrating..." : "Confirm Migration"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
