"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  FileCheck2,
  Search,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import {
  EmptyState,
  GlassCard,
  GlassTabs,
  MetricCard,
  MoneyText,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/modal-dialog";
import {
  FormErrorSummary,
  InlineFieldError,
  notify,
} from "@/components/ui/feedback";
import {
  DocumentUploadZone,
  ManagedDocumentItem,
  xhrUploadTenantDocument,
} from "@/components/documents/document-uploader";
import { TenantActionsMenu } from "@/components/tenants/tenant-actions-menu";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { rupeesToPaise } from "@/lib/money/paise";
import {
  fromCaughtError,
  isValidIndianMobile,
  readApiResponse,
} from "@/lib/errors/client-errors";

interface TenantListRow {
  tenancyId: string;
  tenantId: string;
  tenantCode: string;
  fullLegalName: string;
  mobileNumber: string;
  companyName: string | null;
  status: string;
  isArchived: boolean;
  bedCode: string;
  roomName: string;
  joiningDate: string;
  minimumStayCompletionDate: string;
  nextRentDueDate: string | null;
  grossOutstandingPaise: number;
  availableDepositPaise: number;
  pendingDepositPaise: number;
  documentCount: number;
  canArchive: boolean;
  canRestore: boolean;
  canDelete: boolean;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] || ""}${parts[parts.length - 1]?.[0] || ""}`.toUpperCase();
}

export default function TenantsPage() {
  const [tab, setTab] = useState<
    "ACTIVE" | "NOTICE" | "UPCOMING" | "VACATED" | "ARCHIVED"
  >("ACTIVE");
  const [q, setQ] = useState("");
  const [roomFilter, setRoomFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"name" | "joining" | "outstanding">("name");
  const [rows, setRows] = useState<TenantListRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Opening Balance Migration Modal
  const [migrateOpen, setMigrateOpen] = useState(false);
  const [vacantBeds, setVacantBeds] = useState<
    Array<{ id: string; code: string; roomName: string }>
  >([]);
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
  const [migDocsPhoto, setMigDocsPhoto] = useState<ManagedDocumentItem[]>([]);
  const [migDocsId, setMigDocsId] = useState<ManagedDocumentItem[]>([]);
  const [migIdRef, setMigIdRef] = useState("");
  const [migErrors, setMigErrors] = useState<Record<string, string>>({});
  const [migSubmitting, setMigSubmitting] = useState(false);
  const migFormRef = useRef<HTMLFormElement>(null);

  async function loadTenants() {
    try {
      const res = await fetch(
        `/api/tenants?tab=${tab}&q=${encodeURIComponent(q)}`,
        { cache: "no-store" }
      );
      const parsed = await readApiResponse<{ tenants: TenantListRow[] }>(
        res,
        "Unable to load tenant directory."
      );
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      setRows(parsed.data.tenants || []);
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadTenants();
    }, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, q]);

  const filteredRows = useMemo(() => {
    let list = [...rows];
    if (roomFilter !== "ALL") {
      list = list.filter((r) => r.roomName === roomFilter);
    }
    if (sortBy === "outstanding") {
      list.sort((a, b) => b.grossOutstandingPaise - a.grossOutstandingPaise);
    } else if (sortBy === "joining") {
      list.sort((a, b) => b.joiningDate.localeCompare(a.joiningDate));
    } else {
      list.sort((a, b) => a.fullLegalName.localeCompare(b.fullLegalName));
    }
    return list;
  }, [rows, roomFilter, sortBy]);

  async function openMigrateDialog() {
    setMigErrors({});
    setMigrateOpen(true);
    try {
      const res = await fetch("/api/rooms", { cache: "no-store" });
      const parsed = await readApiResponse<{
        beds: Array<{ id: string; code: string; roomName: string; rawBedStatus: string }>;
      }>(res, "Unable to load available cots.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      const free = (parsed.data.beds || []).filter((b) => b.rawBedStatus === "VACANT");
      setVacantBeds(free);
      setMigBedId(free[0]?.id || "");
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    }
  }

  function resetMigrationForm() {
    setMigName("");
    setMigPhone("");
    setMigAddr("");
    setMigLastPaidEnd("");
    setMigDeposit("5000");
    setMigRentArrears("0");
    setMigElecArrears("0");
    setMigAdvance("0");
    setMigDocsPhoto([]);
    setMigDocsId([]);
    setMigIdRef("");
    setMigErrors({});
  }

  function focusMigField(field: string) {
    const el = migFormRef.current?.querySelector<HTMLElement>(`[data-field="${field}"]`);
    el?.focus();
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function validateMigration(): Record<string, string> {
    const errs: Record<string, string> = {};
    if (migName.trim().length < 2) {
      errs.migName = "Enter the resident's full legal name.";
    }
    if (!isValidIndianMobile(migPhone)) {
      errs.migPhone = "Enter a valid 10-digit Indian mobile number.";
    }
    if (migAddr.trim().length < 4) {
      errs.migAddr = "Enter the resident's permanent address.";
    }
    if (!migBedId) {
      errs.migBedId = "Select an available vacant cot.";
    }
    if (!migJoinDate) {
      errs.migJoinDate = "Select the original joining date.";
    }
    if (!migCommenceDate) {
      errs.migCommenceDate = "Select the billing commencement date.";
    }
    return errs;
  }

  async function handleMigrateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateMigration();
    if (Object.keys(errs).length > 0) {
      setMigErrors(errs);
      const firstKey = Object.keys(errs)[0];
      if (firstKey) focusMigField(firstKey);
      return;
    }

    setMigSubmitting(true);
    try {
      const res = await fetch("/api/tenants/migrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullLegalName: migName.trim(),
          mobileNumber: migPhone.trim(),
          permanentAddress: migAddr.trim(),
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
      const parsed = await readApiResponse<{
        tenantId: string;
        tenancyId: string;
      }>(res, "Unable to complete tenant migration.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      const json = parsed.data;

      // Upload any queued verification documents after migration creates tenantId
      const queued = [
        ...migDocsPhoto.map((item) => ({ item, category: "PHOTOGRAPH", maskedRef: undefined })),
        ...migDocsId.map((item) => ({
          item,
          category: "MASKED_AADHAAR",
          maskedRef: migIdRef || undefined,
        })),
      ];

      let uploadFailures = 0;
      for (const qItem of queued) {
        if (!qItem.item.file || qItem.item.status === "UPLOADED" || qItem.item.status === "INVALID") {
          if (qItem.item.status === "INVALID") uploadFailures += 1;
          continue;
        }
        const upRes = await xhrUploadTenantDocument({
          file: qItem.item.file,
          tenantId: json.tenantId,
          tenancyId: json.tenancyId,
          category: qItem.category,
          maskedReference: qItem.maskedRef,
        });
        if (!upRes.ok) {
          uploadFailures += 1;
        }
      }

      if (uploadFailures > 0) {
        notify.warning(
          `Migrated ${migName.trim()} with attachment warning`,
          `${uploadFailures} document(s) could not be uploaded. Open the tenant profile Documents tab to retry.`
        );
      } else {
        notify.success(
          "Existing tenant migrated",
          `${migName.trim()} added with preserved joining cycle & opening balances.`
        );
      }

      setMigrateOpen(false);
      resetMigrationForm();
      await loadTenants();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setMigSubmitting(false);
    }
  }

  const totalOutstanding = filteredRows.reduce(
    (s, r) => s + r.grossOutstandingPaise,
    0
  );
  const totalDepositHeld = filteredRows.reduce(
    (s, r) => s + r.availableDepositPaise,
    0
  );

  const MIG_LABELS: Record<string, string> = {
    migName: "Full Legal Name",
    migPhone: "Mobile Number",
    migAddr: "Permanent Address",
    migBedId: "Existing Cot",
    migJoinDate: "Original Joining Date",
    migCommenceDate: "Billing Commencement Date",
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Resident Workspace"
        title="Tenants"
        subtitle="Manage active residents, notice-serving tenants, upcoming arrivals, archived records, and migrated residents without exposing private ID numbers."
        actions={
          <>
            <button
              type="button"
              onClick={() => void openMigrateDialog()}
              className="glass-button-secondary inline-flex h-10 items-center gap-1.5 px-3.5 text-xs font-medium"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Migrate Existing Tenant
            </button>
            <Link
              href="/onboarding"
              className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              New Tenant Onboarding
            </Link>
          </>
        }
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <MetricCard
          label="Matching Residents"
          value={filteredRows.length}
          tone="brand"
          subtext={`Category: ${tab.toLowerCase()}`}
        />
        <MetricCard
          label="Gross Outstanding (View)"
          value={<MoneyText paise={totalOutstanding} />}
          tone={totalOutstanding > 0 ? "warning" : "neutral"}
          subtext="Combined rent & electricity dues"
        />
        <MetricCard
          label="Security Deposits Held (View)"
          value={<MoneyText paise={totalDepositHeld} />}
          tone="success"
          subtext="Refundable resident deposits"
        />
      </div>

      {/* Filters Toolbar */}
      <GlassCard className="p-4">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <GlassTabs
              ariaLabel="Tenant status filter"
              value={tab}
              onChange={(t) => {
                setLoading(true);
                setTab(t);
              }}
              tabs={[
                { id: "ACTIVE", label: "Active Tenants" },
                { id: "NOTICE", label: "Serving Notice" },
                { id: "UPCOMING", label: "Upcoming / Drafts" },
                { id: "VACATED", label: "Vacated" },
                { id: "ARCHIVED", label: "Archived" },
              ]}
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <select
              aria-label="Filter by room"
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              className="glass-input h-10 px-3 text-xs font-medium"
            >
              <option value="ALL">All Rooms</option>
              <option value="Room 1">Room 1</option>
              <option value="Room 2">Room 2</option>
              <option value="Room 3">Room 3</option>
            </select>

            <div className="relative">
              <ArrowUpDown
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <select
                aria-label="Sort tenants"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="glass-input h-10 pl-8 pr-3 text-xs font-medium"
              >
                <option value="name">Sort: Name</option>
                <option value="joining">Sort: Latest Joining</option>
                <option value="outstanding">Sort: Highest Dues</option>
              </select>
            </div>

            <search className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search tenants"
                placeholder="Name, phone, company, cot..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="glass-input h-10 w-full pl-9 pr-3 text-sm"
              />
            </search>
          </div>
        </div>
      </GlassCard>

      {loading ? (
        <div className="space-y-3">
          <SkeletonBlock className="h-16" />
          <SkeletonBlock className="h-16" />
        </div>
      ) : filteredRows.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" aria-hidden="true" />}
          title="No tenants in this category"
          description="Onboard a new tenant using the guided onboarding wizard or migrate an existing resident with their opening balances."
          action={
            <>
              <button
                type="button"
                onClick={() => void openMigrateDialog()}
                className="glass-button-secondary px-4 py-2 text-xs font-medium"
              >
                Migrate Existing Tenant
              </button>
              <Link
                href="/onboarding"
                className="glass-button-primary px-4 py-2 text-xs font-semibold"
              >
                Start Onboarding
              </Link>
            </>
          }
        />
      ) : (
        <>
          {/* Desktop Glass Table */}
          <div className="glass-table-wrap hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-xs text-[var(--text-secondary)]">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Resident
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Cot
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Joined
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Next Due
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Outstanding
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Deposit Held
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Docs
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]">
                  {filteredRows.map((row) => (
                    <tr
                      key={row.tenancyId}
                      className="hover:bg-[var(--bg-elevated)]/40"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent-ink)]">
                            {initials(row.fullLegalName)}
                          </span>
                          <div className="min-w-0">
                            <Link
                              href={`/tenants/${row.tenancyId}`}
                              className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent-ink)] hover:underline"
                            >
                              {row.fullLegalName}
                            </Link>
                            <p className="truncate text-xs text-[var(--text-secondary)]">
                              {row.tenantCode} · {row.mobileNumber}
                              {row.companyName ? ` · ${row.companyName}` : ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        {row.bedCode}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatIndianDate(row.joiningDate)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)] tabular-nums">
                        {row.nextRentDueDate
                          ? formatIndianDate(row.nextRentDueDate)
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        <MoneyText
                          paise={row.grossOutstandingPaise}
                          className={
                            row.grossOutstandingPaise > 0
                              ? "text-[var(--warning)]"
                              : ""
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <MoneyText paise={row.availableDepositPaise} />
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                        <span className="inline-flex items-center gap-1">
                          <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {row.documentCount}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge
                            label={row.status.replace(/_/g, " ")}
                            variant={statusToVariant(row.status)}
                          />
                          {row.isArchived && (
                            <StatusBadge label="Archived" variant="neutral" />
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Link
                            href={`/tenants/${row.tenancyId}`}
                            className="text-xs font-semibold text-[var(--accent-ink)] hover:underline"
                          >
                            Open
                          </Link>
                          <TenantActionsMenu
                            tenant={row}
                            onChanged={() => void loadTenants()}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Resident Cards */}
          <div className="space-y-3 md:hidden">
            {filteredRows.map((row) => (
              <div key={row.tenancyId} className="glass-panel p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/tenants/${row.tenancyId}`}
                    className="flex items-center gap-2.5 min-w-0 flex-1"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent-ink)]">
                      {initials(row.fullLegalName)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-sm text-[var(--text-primary)]">
                        {row.fullLegalName}
                      </p>
                      <p className="truncate text-xs text-[var(--text-secondary)]">
                        {row.bedCode} · {row.mobileNumber}
                      </p>
                    </div>
                  </Link>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <StatusBadge
                      label={row.status.replace(/_/g, " ")}
                      variant={statusToVariant(row.status)}
                    />
                    <TenantActionsMenu
                      tenant={row}
                      onChanged={() => void loadTenants()}
                    />
                  </div>
                </div>
                <Link
                  href={`/tenants/${row.tenancyId}`}
                  className="grid grid-cols-3 gap-2 border-t border-[var(--glass-border)] pt-2.5 text-xs"
                >
                  <div>
                    <p className="text-[10px] text-[var(--text-secondary)]">
                      Next Due
                    </p>
                    <p className="font-medium tabular-nums">
                      {row.nextRentDueDate
                        ? formatIndianDate(row.nextRentDueDate)
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[var(--text-secondary)]">
                      Outstanding
                    </p>
                    <p className="font-semibold tabular-nums">
                      <MoneyText paise={row.grossOutstandingPaise} />
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-[var(--text-secondary)]">
                      Deposit
                    </p>
                    <p className="font-semibold tabular-nums">
                      <MoneyText paise={row.availableDepositPaise} />
                    </p>
                  </div>
                </Link>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Opening Balance Migration Dialog */}
      <ModalDialog
        open={migrateOpen}
        onClose={() => {
          if (!migSubmitting) setMigrateOpen(false);
        }}
        title="Migrate Existing Tenant (Opening Balances)"
        subtitle="Preserves original joining date for rent cycle & lock-in without generating retroactive historical charges"
        maxWidthClass="w-full max-w-2xl"
      >
        <form
          ref={migFormRef}
          noValidate
          onSubmit={handleMigrateSubmit}
          className="space-y-4"
        >
          <FormErrorSummary
            errors={Object.entries(migErrors).map(([field, message]) => ({
              field,
              label: MIG_LABELS[field] || field,
              message,
            }))}
            onFocusField={focusMigField}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="mig-name" className="mb-1 block text-xs font-medium">
                Full Legal Name *
              </label>
              <input
                id="mig-name"
                data-field="migName"
                value={migName}
                onChange={(e) => {
                  setMigName(e.target.value);
                  if (migErrors.migName)
                    setMigErrors((p) => ({ ...p, migName: "" }));
                }}
                className={`glass-input h-10 w-full px-3 text-sm ${
                  migErrors.migName ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={migErrors.migName} />
            </div>
            <div>
              <label htmlFor="mig-phone" className="mb-1 block text-xs font-medium">
                Mobile Number *
              </label>
              <input
                id="mig-phone"
                data-field="migPhone"
                inputMode="numeric"
                value={migPhone}
                onChange={(e) => {
                  setMigPhone(e.target.value);
                  if (migErrors.migPhone)
                    setMigErrors((p) => ({ ...p, migPhone: "" }));
                }}
                className={`glass-input h-10 w-full px-3 text-sm ${
                  migErrors.migPhone ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={migErrors.migPhone} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="mig-addr" className="mb-1 block text-xs font-medium">
                Permanent Address *
              </label>
              <input
                id="mig-addr"
                data-field="migAddr"
                value={migAddr}
                onChange={(e) => {
                  setMigAddr(e.target.value);
                  if (migErrors.migAddr)
                    setMigErrors((p) => ({ ...p, migAddr: "" }));
                }}
                className={`glass-input h-10 w-full px-3 text-sm ${
                  migErrors.migAddr ? "!border-[#B81D1D]" : ""
                }`}
              />
              <InlineFieldError message={migErrors.migAddr} />
            </div>
            <div>
              <label htmlFor="mig-bed" className="mb-1 block text-xs font-medium">
                Existing Cot *
              </label>
              <select
                id="mig-bed"
                data-field="migBedId"
                value={migBedId}
                onChange={(e) => setMigBedId(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              >
                {vacantBeds.length === 0 ? (
                  <option value="">No vacant cots available</option>
                ) : (
                  vacantBeds.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.roomName} — {b.code}
                    </option>
                  ))
                )}
              </select>
              <InlineFieldError message={migErrors.migBedId} />
            </div>
            <div>
              <label htmlFor="mig-join" className="mb-1 block text-xs font-medium">
                Original Joining Date *
              </label>
              <input
                id="mig-join"
                data-field="migJoinDate"
                type="date"
                value={migJoinDate}
                onChange={(e) => setMigJoinDate(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              />
              <InlineFieldError message={migErrors.migJoinDate} />
            </div>
            <div>
              <label htmlFor="mig-comm" className="mb-1 block text-xs font-medium">
                Billing Commencement Date *
              </label>
              <input
                id="mig-comm"
                data-field="migCommenceDate"
                type="date"
                value={migCommenceDate}
                onChange={(e) => setMigCommenceDate(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              />
              <InlineFieldError message={migErrors.migCommenceDate} />
            </div>
            <div>
              <label htmlFor="mig-last" className="mb-1 block text-xs font-medium">
                Last Paid Cycle End Date (optional)
              </label>
              <input
                id="mig-last"
                type="date"
                value={migLastPaidEnd}
                onChange={(e) => setMigLastPaidEnd(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="mig-dep" className="mb-1 block text-xs font-medium">
                Deposit Currently Held (₹)
              </label>
              <input
                id="mig-dep"
                inputMode="decimal"
                value={migDeposit}
                onChange={(e) => setMigDeposit(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="mig-rent" className="mb-1 block text-xs font-medium">
                Previous Rent Arrears (₹)
              </label>
              <input
                id="mig-rent"
                inputMode="decimal"
                value={migRentArrears}
                onChange={(e) => setMigRentArrears(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="mig-elec" className="mb-1 block text-xs font-medium">
                Previous Electricity Arrears (₹)
              </label>
              <input
                id="mig-elec"
                inputMode="decimal"
                value={migElecArrears}
                onChange={(e) => setMigElecArrears(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="mig-adv" className="mb-1 block text-xs font-medium">
                Opening Advance Credit (₹)
              </label>
              <input
                id="mig-adv"
                inputMode="decimal"
                value={migAdvance}
                onChange={(e) => setMigAdvance(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm tabular-nums"
              />
            </div>
          </div>

          {/* Optional KYC Attachments for Migrated Residents */}
          <div className="space-y-3 border-t border-[var(--glass-border)] pt-3">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Verification Documents (Optional — upload privately with tenant record)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DocumentUploadZone
                title="Resident Photograph"
                description="Passport or live camera capture"
                required={false}
                imagesOnly
                cameraFacing="user"
                items={migDocsPhoto}
                onFilesValidated={(newItems) => setMigDocsPhoto(newItems.slice(0, 1))}
                onRemoveItem={(localId) =>
                  setMigDocsPhoto((prev) => prev.filter((x) => x.localId !== localId))
                }
                onReplaceItem={(localId, item) =>
                  setMigDocsPhoto((prev) =>
                    prev.map((x) => (x.localId === localId ? item : x))
                  )
                }
              />
              <div className="space-y-2">
                <DocumentUploadZone
                  title="Masked Aadhaar / ID Proof"
                  description="Front/back photo or PDF; mask first 8 digits"
                  required={false}
                  multiple
                  cameraFacing="environment"
                  items={migDocsId}
                  onFilesValidated={(newItems) =>
                    setMigDocsId((prev) => [...prev, ...newItems].slice(0, 2))
                  }
                  onRemoveItem={(localId) =>
                    setMigDocsId((prev) => prev.filter((x) => x.localId !== localId))
                  }
                  onReplaceItem={(localId, item) =>
                    setMigDocsId((prev) =>
                      prev.map((x) => (x.localId === localId ? item : x))
                    )
                  }
                />
                <input
                  value={migIdRef}
                  maxLength={4}
                  onChange={(e) => setMigIdRef(e.target.value.replace(/\D/g, ""))}
                  placeholder="Optional last 4 Aadhaar digits"
                  className="glass-input h-9 w-full px-3 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setMigrateOpen(false)}
              disabled={migSubmitting}
              className="glass-button-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={migSubmitting}
              className="glass-button-primary px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              {migSubmitting ? "Migrating tenant..." : "Confirm Migration"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
