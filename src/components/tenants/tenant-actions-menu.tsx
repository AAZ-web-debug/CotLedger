"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  ArrowRightLeft,
  BellRing,
  CreditCard,
  DoorOpen,
  Edit3,
  FileText,
  History,
  MoreVertical,
  ShieldAlert,
  Trash2,
  User,
} from "lucide-react";
import { useCurrentUser } from "@/components/layout/app-shell";
import {
  ConfirmDialog,
  DestructiveConfirmDialog,
  ModalDialog,
} from "@/components/ui/modal-dialog";
import { notify } from "@/components/ui/feedback";
import { EditTenantDialog } from "@/components/tenants/edit-tenant-dialog";
import { fromCaughtError, readApiResponse } from "@/lib/errors/client-errors";
import { hasPermission, PERMISSIONS } from "@/server/authorization/permissions";

export interface TenantActionTarget {
  tenancyId: string;
  tenantId: string;
  tenantCode?: string;
  fullLegalName: string;
  mobileNumber?: string;
  status: string;
  isArchived?: boolean;
  bedCode?: string | null;
  canArchive?: boolean;
  canRestore?: boolean;
  canDelete?: boolean;
}

interface DeletionEligibility {
  eligible: boolean;
  blockers: string[];
  counts: {
    documents: number;
  };
  willReleaseBedCode: string | null;
}

export function TenantActionsMenu({
  tenant,
  onChanged,
  onDeleted,
  showViewProfile = true,
  triggerLabel,
  triggerClassName,
}: {
  tenant: TenantActionTarget;
  onChanged?: () => void;
  onDeleted?: () => void;
  showViewProfile?: boolean;
  triggerLabel?: string;
  triggerClassName?: string;
}) {
  const router = useRouter();
  const user = useCurrentUser();
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const [editOpen, setEditOpen] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [checkingDelete, setCheckingDelete] = useState(false);
  const [eligibility, setEligibility] = useState<DeletionEligibility | null>(null);
  const [deleteBlockedOpen, setDeleteBlockedOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [working, setWorking] = useState(false);

  const canEdit = user ? hasPermission(user, PERMISSIONS.EDIT_TENANT) : false;
  const canViewDocs = user ? hasPermission(user, PERMISSIONS.VIEW_TENANTS) : false;
  const canRecordPayment = user ? hasPermission(user, PERMISSIONS.RECORD_PAYMENT) : false;
  const canTransfer = user ? hasPermission(user, PERMISSIONS.TRANSFER_BED) : false;
  const canNoticeOrCheckout = user
    ? hasPermission(user, PERMISSIONS.MANAGE_NOTICES) ||
      hasPermission(user, PERMISSIONS.PREPARE_CHECKOUT)
    : false;
  const canRemind = user ? hasPermission(user, PERMISSIONS.SEND_REMINDERS) : false;
  const isOwner = user?.role === "OWNER";

  const isActiveStay =
    tenant.status === "ACTIVE" || tenant.status === "NOTICE_SERVING";
  const allowArchive =
    canEdit &&
    !tenant.isArchived &&
    (tenant.canArchive ?? (tenant.status === "VACATED" || tenant.status === "TERMINATED" || tenant.status === "DRAFT"));
  const allowRestore = canEdit && Boolean(tenant.isArchived);

  useEffect(() => {
    if (!menuOpen) return;

    function updatePosition() {
      const btn = btnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const menuWidth = 236;
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      const left = Math.min(
        Math.max(12, rect.right - menuWidth),
        viewportW - menuWidth - 12
      );
      const estimatedHeight = 320;
      const top =
        rect.bottom + 6 + estimatedHeight > viewportH
          ? Math.max(12, rect.top - Math.min(estimatedHeight, rect.top - 12))
          : rect.bottom + 6;
      setCoords({ top, left });
    }

    updatePosition();

    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        btnRef.current?.contains(target)
      ) {
        return;
      }
      setMenuOpen(false);
    }

    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        btnRef.current?.focus();
      }
    }

    function handleScroll() {
      setMenuOpen(false);
    }

    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEscape);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEscape);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [menuOpen]);

  async function handleArchiveToggle(targetArchived: boolean) {
    setWorking(true);
    try {
      const res = await fetch(`/api/tenants/${tenant.tenancyId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: targetArchived }),
      });
      const parsed = await readApiResponse(res, "Unable to update tenant archive status.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        targetArchived ? "Tenant record archived" : "Archived record restored",
        targetArchived
          ? `${tenant.fullLegalName} moved to Archived records. Financial history remains intact.`
          : `${tenant.fullLegalName} restored without allocating a bed or generating new rent.`
      );
      setArchiveConfirmOpen(false);
      setRestoreConfirmOpen(false);
      onChanged?.();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setWorking(false);
    }
  }

  async function handleOpenPermanentDelete() {
    setMenuOpen(false);
    setCheckingDelete(true);
    try {
      const res = await fetch(`/api/tenants/${tenant.tenancyId}`, {
        cache: "no-store",
      });
      const parsed = await readApiResponse<{
        deletionEligibility: DeletionEligibility;
      }>(res, "Unable to inspect tenant dependency records.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      const json = parsed.data;
      setEligibility(json.deletionEligibility);
      if (json.deletionEligibility.eligible) {
        setDeleteConfirmOpen(true);
      } else {
        setDeleteBlockedOpen(true);
      }
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setCheckingDelete(false);
    }
  }

  async function handleConfirmDelete() {
    setWorking(true);
    try {
      const res = await fetch(`/api/tenants/${tenant.tenancyId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: "Owner permanent deletion of eligible draft or erroneous tenant entry",
        }),
      });
      const parsed = await readApiResponse<{
        releasedBedCode: string | null;
        documentsRemoved: number;
        storageCleanupWarnings: string[];
      }>(res, "Unable to delete tenant record.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      const json = parsed.data;
      setDeleteConfirmOpen(false);
      if (json.storageCleanupWarnings && json.storageCleanupWarnings.length > 0) {
        notify.warning(
          "Tenant deleted with storage warning",
          `${tenant.fullLegalName} removed from database, but ${json.storageCleanupWarnings.length} stored file(s) could not be unlinked automatically.`
        );
      } else {
        notify.success(
          "Tenant permanently deleted",
          json.releasedBedCode
            ? `${tenant.fullLegalName} removed and cot ${json.releasedBedCode} released back to Vacant.`
            : `${tenant.fullLegalName} and associated records permanently removed.`
        );
      }
      if (onDeleted) {
        onDeleted();
      } else {
        onChanged?.();
      }
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setWorking(false);
    }
  }

  function navigateTo(path: string) {
    setMenuOpen(false);
    router.push(path);
  }

  const menuPortal =
    menuOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`Actions for ${tenant.fullLegalName}`}
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-[90] w-[236px] rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-card)]/96 p-1.5 backdrop-blur-xl shadow-2xl animate-cot-in"
          >
            <div className="border-b border-[var(--glass-border)] px-2.5 py-2">
              <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {tenant.fullLegalName}
              </p>
              <p className="truncate text-[10px] text-[var(--text-secondary)]">
                {tenant.tenantCode || "Tenant"}
                {tenant.bedCode && tenant.bedCode !== "UNASSIGNED"
                  ? ` · Cot ${tenant.bedCode}`
                  : ""}
              </p>
            </div>

            <div className="py-1 space-y-0.5">
              {showViewProfile && (
                <MenuButton
                  icon={User}
                  label="View Profile"
                  onClick={() => navigateTo(`/tenants/${tenant.tenancyId}`)}
                />
              )}
              {canEdit && (
                <MenuButton
                  icon={Edit3}
                  label="Edit Tenant Details"
                  onClick={() => {
                    setMenuOpen(false);
                    setEditOpen(true);
                  }}
                />
              )}
              {canViewDocs && (
                <MenuButton
                  icon={FileText}
                  label="View Documents"
                  onClick={() =>
                    navigateTo(`/tenants/${tenant.tenancyId}?tab=documents`)
                  }
                />
              )}
              {canRecordPayment && tenant.status !== "DRAFT" && (
                <MenuButton
                  icon={CreditCard}
                  label="Record Payment"
                  onClick={() =>
                    navigateTo(`/rent-payments?record=${tenant.tenancyId}`)
                  }
                />
              )}
              <MenuButton
                icon={History}
                label="Payment History"
                onClick={() =>
                  navigateTo(`/tenants/${tenant.tenancyId}?tab=payments`)
                }
              />
              {canRemind && isActiveStay && (
                <MenuButton
                  icon={BellRing}
                  label="Send Reminder"
                  onClick={() =>
                    navigateTo(`/operations/reminders?tenancy=${tenant.tenancyId}`)
                  }
                />
              )}
              {canTransfer && isActiveStay && (
                <MenuButton
                  icon={ArrowRightLeft}
                  label="Transfer Cot"
                  onClick={() => navigateTo(`/rooms?transfer=${tenant.tenancyId}`)}
                />
              )}
              {canNoticeOrCheckout && isActiveStay && (
                <MenuButton
                  icon={DoorOpen}
                  label={
                    tenant.status === "NOTICE_SERVING"
                      ? "Notice & Checkout"
                      : "Record Notice / Checkout"
                  }
                  onClick={() => navigateTo(`/checkout?tenancy=${tenant.tenancyId}`)}
                />
              )}
            </div>

            {(allowArchive || allowRestore || isOwner) && (
              <div className="border-t border-[var(--glass-border)] pt-1 space-y-0.5">
                {allowArchive && (
                  <MenuButton
                    icon={Archive}
                    label="Archive Record"
                    onClick={() => {
                      setMenuOpen(false);
                      setArchiveConfirmOpen(true);
                    }}
                  />
                )}
                {allowRestore && (
                  <MenuButton
                    icon={ArchiveRestore}
                    label="Restore Archived Record"
                    onClick={() => {
                      setMenuOpen(false);
                      setRestoreConfirmOpen(true);
                    }}
                  />
                )}
                {isOwner && (
                  <MenuButton
                    icon={Trash2}
                    danger
                    label={
                      tenant.status === "DRAFT"
                        ? "Delete Draft"
                        : "Delete Accidental Entry"
                    }
                    onClick={() => void handleOpenPermanentDelete()}
                  />
                )}
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={checkingDelete}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={`More actions for ${tenant.fullLegalName}`}
        onClick={(e) => {
          e.stopPropagation();
          setMenuOpen((v) => !v);
        }}
        className={
          triggerClassName ||
          "glass-button-secondary inline-flex h-9 items-center justify-center gap-1.5 px-2.5 text-xs font-medium disabled:opacity-50"
        }
      >
        <MoreVertical className="h-4 w-4" aria-hidden="true" />
        {triggerLabel && <span>{triggerLabel}</span>}
      </button>

      {menuPortal}

      <EditTenantDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        tenancyId={tenant.tenancyId}
        onSaved={onChanged}
      />

      <ConfirmDialog
        open={archiveConfirmOpen}
        onClose={() => setArchiveConfirmOpen(false)}
        onConfirm={() => void handleArchiveToggle(true)}
        loading={working}
        title="Archive Tenant Record"
        message={`Move ${tenant.fullLegalName} (${tenant.tenantCode || "record"}) into the Archived records filter?`}
        consequences={[
          "Excluded from active resident directory and occupancy lists.",
          "All payments, receipts, settlements, and retained documents remain intact.",
          "Historical financial reports continue to reflect this tenancy accurately.",
        ]}
        confirmLabel="Archive Record"
      />

      <ConfirmDialog
        open={restoreConfirmOpen}
        onClose={() => setRestoreConfirmOpen(false)}
        onConfirm={() => void handleArchiveToggle(false)}
        loading={working}
        title="Restore Archived Record"
        message={`Restore ${tenant.fullLegalName} from the archive to inactive/former directory view?`}
        consequences={[
          "Does NOT allocate a cot or create a new active tenancy.",
          "Does NOT restart monthly rent generation or reopen any settled checkout.",
          "Use Tenant Onboarding if this person returns for a new stay.",
        ]}
        confirmLabel="Restore Record"
      />

      <ModalDialog
        open={deleteBlockedOpen}
        onClose={() => setDeleteBlockedOpen(false)}
        title="Permanent Deletion Blocked"
        subtitle={`${tenant.fullLegalName} (${tenant.tenantCode || "Tenant"})`}
        maxWidthClass="w-full max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl border border-[#B81D1D]/30 bg-[#B81D1D]/10 p-3.5 text-xs text-[var(--danger-ink)]">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold text-[var(--text-primary)]">
                Financial and occupancy records cannot be cascade-deleted
              </p>
              <p className="mt-1 text-[var(--text-secondary)]">
                CotLedger blocks permanent deletion whenever a tenant has financial ledger entries,
                occupancy intervals, or operational history so audit integrity is never lost.
              </p>
            </div>
          </div>

          {eligibility && eligibility.blockers.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-[var(--text-primary)]">
                Blocking dependencies detected:
              </p>
              <ul className="space-y-1 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-xs text-[var(--text-secondary)]">
                {eligibility.blockers.map((b) => (
                  <li key={b} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#B81D1D]" aria-hidden="true" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-xs text-[var(--text-secondary)]">
            {isActiveStay
              ? "If the resident is leaving, record their vacating notice and complete settlement under Notice & Checkout."
              : "Since this tenancy is already vacated, you may use Archive Record instead to hide it from active lists while preserving audit history."}
          </p>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteBlockedOpen(false)}
              className="glass-button-secondary px-4 py-2 text-sm font-medium"
            >
              Close
            </button>
            {isActiveStay ? (
              <button
                type="button"
                onClick={() => {
                  setDeleteBlockedOpen(false);
                  navigateTo(`/checkout?tenancy=${tenant.tenancyId}`);
                }}
                className="glass-button-primary px-4 py-2 text-sm font-semibold"
              >
                Go to Notice & Checkout
              </button>
            ) : allowArchive ? (
              <button
                type="button"
                onClick={() => {
                  setDeleteBlockedOpen(false);
                  setArchiveConfirmOpen(true);
                }}
                className="glass-button-primary px-4 py-2 text-sm font-semibold"
              >
                Archive Instead
              </button>
            ) : null}
          </div>
        </div>
      </ModalDialog>

      <DestructiveConfirmDialog
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
        loading={working}
        title={
          tenant.status === "DRAFT"
            ? "Delete Draft Onboarding Record"
            : "Permanently Delete Tenant Entry"
        }
        subtitle="Owner-only permanent removal of an accidental or draft record"
        details={[
          { label: "Tenant Name", value: tenant.fullLegalName },
          { label: "Tenant ID", value: tenant.tenantCode || tenant.tenantId },
          {
            label: "Cot Released",
            value: eligibility?.willReleaseBedCode
              ? `${eligibility.willReleaseBedCode} → VACANT`
              : "None allocated",
          },
          {
            label: "Documents Removed",
            value: `${eligibility?.counts.documents ?? 0} private file(s)`,
          },
        ]}
        warningText="This permanently deletes this draft/erroneous profile, employment/contact info, and private files. This action is audited and cannot be undone."
        requireTypedPhrase="DELETE"
        confirmLabel="Delete Tenant"
      />
    </>
  );
}

function MenuButton({
  icon: Icon,
  label,
  onClick,
  danger = false,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition ${
        danger
          ? "text-[var(--danger-ink)] hover:bg-[#B81D1D]/10"
          : "text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/80"
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
}
