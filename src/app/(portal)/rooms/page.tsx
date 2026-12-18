"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRightLeft,
  BedDouble,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  UserPlus,
  Wrench,
  XCircle,
} from "lucide-react";
import {
  EmptyState,
  GlassCard,
  MoneyText,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
  TimelineList,
} from "@/components/ui/primitives";
import { ConfirmDialog, ModalDialog, SideDrawer } from "@/components/ui/modal-dialog";
import {
  FormErrorSummary,
  InlineFieldError,
  notify,
} from "@/components/ui/feedback";
import { TenantActionsMenu } from "@/components/tenants/tenant-actions-menu";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import {
  fromCaughtError,
  isValidIndianMobile,
  readApiResponse,
} from "@/lib/errors/client-errors";

interface BedItem {
  id: string;
  code: string;
  label: string;
  roomCode: string;
  roomName: string;
  status: string;
  rawBedStatus: string;
  tenancyId: string | null;
  tenantId: string | null;
  tenantCode: string | null;
  tenancyStatus: string | null;
  tenantName: string | null;
  joiningDate: string | null;
  nextRentDueDate: string | null;
  pendingRentPaise: number;
  pendingElectricityPaise: number;
  noticeStatus: string | null;
  reservation: { applicantName: string; expectedJoiningDate: string } | null;
}

interface RoomsData {
  rooms: Array<{ id: string; code: string; name: string; capacity: number }>;
  beds: BedItem[];
  occupancyHistory: Array<{
    id: string;
    bedCode: string;
    tenantName: string;
    tenancyId: string;
    startDate: string;
    endDate: string | null;
    transferReason: string | null;
  }>;
  reservations: Array<{
    id: string;
    bedId: string;
    bedCode: string;
    applicantName: string;
    applicantPhone: string;
    expectedJoiningDate: string;
    notes: string | null;
  }>;
}

function CotGraphic({ status }: { status: string }) {
  const tone =
    status === "OCCUPIED"
      ? { stroke: "#08704F", fill: "rgba(8, 112, 79, 0.16)", pillow: "#08704F" }
      : status === "NOTICE_PERIOD"
        ? { stroke: "#D97706", fill: "rgba(217, 119, 6, 0.16)", pillow: "#D97706" }
        : status === "RESERVED"
          ? { stroke: "#D97706", fill: "rgba(217, 119, 6, 0.14)", pillow: "#D97706" }
          : status === "UNDER_MAINTENANCE"
            ? { stroke: "#7C3AED", fill: "rgba(124, 58, 237, 0.14)", pillow: "#7C3AED" }
            : { stroke: "#6366F1", fill: "rgba(31, 26, 113, 0.06)", pillow: "#94A3B8" };

  return (
    <svg viewBox="0 0 88 38" className="h-9 w-20 shrink-0" aria-hidden="true">
      <rect
        x="2"
        y="4"
        width="84"
        height="30"
        rx="8"
        fill={tone.fill}
        stroke={tone.stroke}
        strokeWidth="1.4"
        strokeDasharray={status === "VACANT" ? "4 3" : undefined}
      />
      {/* Headboard + Pillow */}
      <rect
        x="8"
        y="10"
        width="16"
        height="18"
        rx="4"
        fill={tone.pillow}
        fillOpacity={status === "VACANT" ? 0.35 : 0.78}
      />
      {/* Cot mattress lines */}
      <line
        x1="30"
        y1="14"
        x2="74"
        y2="14"
        stroke={tone.stroke}
        strokeOpacity="0.45"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <line
        x1="30"
        y1="22"
        x2="64"
        y2="22"
        stroke={tone.stroke}
        strokeOpacity="0.3"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function RoomsPage() {
  const searchParams = useSearchParams();
  const transferParam = searchParams.get("transfer");
  const [data, setData] = useState<RoomsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedBedId, setSelectedBedId] = useState<string | null>(null);

  // Reserve Modal
  const [reserveBed, setReserveBed] = useState<BedItem | null>(null);
  const [applicantName, setApplicantName] = useState("");
  const [applicantPhone, setApplicantPhone] = useState("");
  const [expectedJoiningDate, setExpectedJoiningDate] = useState(todayIST());
  const [reserveNotes, setReserveNotes] = useState("");
  const [reserveErrors, setReserveErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  // Transfer Modal
  const [transferBedSource, setTransferBedSource] = useState<BedItem | null>(null);
  const [targetBedId, setTargetBedId] = useState("");
  const [transferDate, setTransferDate] = useState(todayIST());
  const [transferReason, setTransferReason] = useState("");
  const [transferErrors, setTransferErrors] = useState<Record<string, string>>({});
  const reserveFormRef = useRef<HTMLFormElement>(null);
  const transferFormRef = useRef<HTMLFormElement>(null);

  // Confirmations
  const [cancelReserveBedId, setCancelReserveBedId] = useState<string | null>(null);
  const [maintenanceBed, setMaintenanceBed] = useState<BedItem | null>(null);

  async function loadRooms() {
    try {
      const res = await fetch("/api/rooms", { cache: "no-store" });
      const parsed = await readApiResponse<RoomsData>(res, "Could not load rooms & cots.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      setData(parsed.data);
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadRooms();
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!transferParam || !data) return;
    const match = data.beds.find((b) => b.tenancyId === transferParam);
    const free = data.beds.filter((b) => b.rawBedStatus === "VACANT" && !b.reservation);
    if (match && free.length > 0) {
      Promise.resolve().then(() => {
        setTransferBedSource(match);
        setTargetBedId(free[0]?.id || "");
      });
    }
  }, [transferParam, data]);

  const selectedBed = useMemo(
    () => data?.beds.find((b) => b.id === selectedBedId) ?? null,
    [data, selectedBedId]
  );

  async function handleToggleMaintenance(bed: BedItem) {
    const underMaintenance = bed.rawBedStatus !== "UNDER_MAINTENANCE";
    setSubmitting(true);
    try {
      const res = await fetch(`/api/beds/${bed.id}/maintenance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          underMaintenance,
          notes: underMaintenance ? "Marked under maintenance" : null,
        }),
      });
      const parsed = await readApiResponse(res, "Failed to update cot maintenance status.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        underMaintenance
          ? `${bed.code} marked under maintenance`
          : `${bed.code} restored to vacant`
      );
      setMaintenanceBed(null);
      await loadRooms();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReserveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reserveBed) return;
    const errs: Record<string, string> = {};
    if (applicantName.trim().length < 2) {
      errs.applicantName = "Enter the incoming resident's name.";
    }
    if (!isValidIndianMobile(applicantPhone)) {
      errs.applicantPhone = "Enter a valid 10-digit Indian mobile number.";
    }
    if (!expectedJoiningDate) {
      errs.expectedJoiningDate = "Select the expected joining date.";
    }
    if (Object.keys(errs).length > 0) {
      setReserveErrors(errs);
      const firstKey = Object.keys(errs)[0];
      if (firstKey) {
        reserveFormRef.current?.querySelector<HTMLElement>(`[data-field="${firstKey}"]`)?.focus();
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/beds/${reserveBed.id}/reserve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicantName: applicantName.trim(),
          applicantPhone: applicantPhone.trim(),
          expectedJoiningDate,
          notes: reserveNotes.trim(),
        }),
      });
      const parsed = await readApiResponse(res, "Unable to reserve this cot.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(`Cot ${reserveBed.code} reserved`, `Held for ${applicantName.trim()}.`);
      setReserveBed(null);
      setApplicantName("");
      setApplicantPhone("");
      setReserveNotes("");
      setReserveErrors({});
      await loadRooms();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelReservation(bedId: string) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/beds/${bedId}/reserve`, { method: "DELETE" });
      const parsed = await readApiResponse(res, "Unable to release reservation.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success("Reservation released", "The cot is now open and vacant.");
      setCancelReserveBedId(null);
      await loadRooms();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTransferSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!transferBedSource?.tenancyId) return;
    const errs: Record<string, string> = {};
    if (!targetBedId) errs.targetBedId = "Select an available destination cot.";
    if (!transferDate) errs.transferDate = "Select the effective transfer date.";
    if (transferReason.trim().length < 3) {
      errs.transferReason = "Enter a brief reason for transfer (at least 3 characters).";
    }
    if (Object.keys(errs).length > 0) {
      setTransferErrors(errs);
      const firstKey = Object.keys(errs)[0];
      if (firstKey) {
        transferFormRef.current?.querySelector<HTMLElement>(`[data-field="${firstKey}"]`)?.focus();
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/tenancies/${transferBedSource.tenancyId}/transfer-bed`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetBedId,
            transferDate,
            reason: transferReason.trim(),
          }),
        }
      );
      const parsed = await readApiResponse(res, "Cot transfer could not be completed.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        "Cot transfer completed",
        `${transferBedSource.tenantName} moved without altering rental cycle or 6-month lock-in.`
      );
      setTransferBedSource(null);
      setTransferReason("");
      setTransferErrors({});
      await loadRooms();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-14 w-72" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <SkeletonBlock className="h-72" />
          <SkeletonBlock className="h-72" />
          <SkeletonBlock className="h-72" />
        </div>
      </div>
    );
  }

  const vacantBeds = data.beds.filter((b) => b.rawBedStatus === "VACANT");
  const occupiedCount = data.beds.filter((b) => b.tenancyId).length;
  const reservedCount = data.beds.filter((b) => b.rawBedStatus === "RESERVED").length;
  const maintCount = data.beds.filter((b) => b.rawBedStatus === "UNDER_MAINTENANCE").length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Schematic Accommodation Map"
        title="Rooms & Cots"
        subtitle="2 BHK residential apartment organized into 3 schematic accommodation areas (8 individual cots at ₹2,000/month)."
        actions={
          <Link
            href="/onboarding"
            className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold"
          >
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Onboard Tenant
          </Link>
        }
      />

      {/* Legend & Summary Strip */}
      <GlassCard className="flex flex-wrap items-center justify-between gap-3 py-3.5 px-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <StatusBadge label={`${occupiedCount} Occupied`} variant="success" />
          <StatusBadge label={`${vacantBeds.length} Vacant`} variant="info" />
          <StatusBadge label={`${reservedCount} Reserved`} variant="warning" />
          <StatusBadge label={`${maintCount} Maintenance`} variant="purple" />
        </div>
        <p className="text-[11px] text-[var(--text-secondary)]">
          Click any cot tile to inspect tenant dues, reserve, transfer, or toggle maintenance.
        </p>
      </GlassCard>

      {/* Interactive Schematic Map (3 Accommodation Areas) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {data.rooms.map((room) => {
          const roomBeds = data.beds.filter((b) => b.roomCode === room.code);
          const roomOccupied = roomBeds.filter((b) => b.tenancyId).length;
          return (
            <GlassCard key={room.id} elevated={roomOccupied > 0} className="flex flex-col">
              <div className="mb-4 flex items-center justify-between border-b border-[var(--glass-border)] pb-3">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    {room.name}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Schematic zone · {room.capacity} rentable cots
                  </p>
                </div>
                <span className="rounded-full border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-2.5 py-1 text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                  {roomOccupied}/{room.capacity}
                </span>
              </div>

              <div className="space-y-3 flex-1">
                {roomBeds.map((bed) => {
                  const totalDue = bed.pendingRentPaise + bed.pendingElectricityPaise;
                  const selected = selectedBedId === bed.id;
                  return (
                    <button
                      key={bed.id}
                      type="button"
                      onClick={() => setSelectedBedId(bed.id)}
                      className={`group w-full rounded-2xl border p-3.5 text-left transition-all duration-150 ${
                        selected
                          ? "border-[var(--accent-ink)] bg-[var(--accent-soft)] shadow-md"
                          : "border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] hover:-translate-y-0.5 hover:border-[var(--accent-border)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                            {bed.code}
                          </span>
                          <StatusBadge
                            label={bed.status.replace(/_/g, " ")}
                            variant={statusToVariant(bed.status)}
                          />
                        </div>
                        {totalDue > 0 && (
                          <span className="text-xs font-semibold text-[var(--warning)] tabular-nums">
                            Due <MoneyText paise={totalDue} />
                          </span>
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-3">
                        <CotGraphic status={bed.status} />
                        <div className="min-w-0 flex-1 text-right">
                          {bed.tenancyId ? (
                            <>
                              <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                                {bed.tenantName}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                                Next due:{" "}
                                {bed.nextRentDueDate
                                  ? formatIndianDate(bed.nextRentDueDate)
                                  : "Settled"}
                              </p>
                            </>
                          ) : bed.reservation ? (
                            <>
                              <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                {bed.reservation.applicantName}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                                Joins{" "}
                                {formatIndianDate(bed.reservation.expectedJoiningDate)}
                              </p>
                            </>
                          ) : bed.rawBedStatus === "UNDER_MAINTENANCE" ? (
                            <p className="text-xs font-medium text-[var(--text-secondary)]">
                              Temporarily unavailable
                            </p>
                          ) : (
                            <>
                              <p className="text-xs font-medium text-[var(--text-primary)]">
                                Ready to allocate
                              </p>
                              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                                ₹2,000/mo · ₹5,000 deposit
                              </p>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </GlassCard>
          );
        })}
      </div>

      {/* Bed Occupancy History */}
      <GlassCard>
        <SectionHeader
          title="Bed Occupancy History"
          subtitle="Immutable occupancy intervals across cot transfers and checkouts"
        />
        <div className="mt-4">
          {data.occupancyHistory.length === 0 ? (
            <EmptyState
              icon={<History className="h-6 w-6" aria-hidden="true" />}
              title="No occupancy intervals recorded yet"
              description="Allocating a cot during onboarding or transferring an existing tenant creates permanent occupancy history here."
              action={
                <Link href="/onboarding" className="glass-button-secondary px-3.5 py-2 text-xs font-medium">
                  Onboard Tenant
                </Link>
              }
            />
          ) : (
            <TimelineList
              items={data.occupancyHistory.map((h) => ({
                id: h.id,
                title: `${h.bedCode} · ${h.tenantName}`,
                subtitle: h.transferReason || (h.endDate ? "Tenancy completed" : "Active occupancy"),
                timestamp: `${formatIndianDate(h.startDate)} → ${
                  h.endDate ? formatIndianDate(h.endDate) : "Active"
                }`,
                badge: {
                  label: h.endDate ? "Closed" : "Active",
                  variant: h.endDate ? "neutral" : "success",
                },
                tone: h.endDate ? "neutral" : "success",
              }))}
            />
          )}
        </div>
      </GlassCard>

      {/* Cot Detail & Contextual Actions Drawer */}
      <SideDrawer
        open={Boolean(selectedBed)}
        onClose={() => setSelectedBedId(null)}
        title={selectedBed ? `${selectedBed.roomName} · ${selectedBed.code}` : ""}
        subtitle={selectedBed ? `Status: ${selectedBed.status.replace(/_/g, " ")}` : undefined}
      >
        {selectedBed && (
          <div className="space-y-5">
            <div className="flex items-center justify-between rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-4">
              <CotGraphic status={selectedBed.status} />
              <div className="text-right">
                <StatusBadge
                  label={selectedBed.status.replace(/_/g, " ")}
                  variant={statusToVariant(selectedBed.status)}
                />
                <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                  Cot identifier: <strong className="text-[var(--text-primary)]">{selectedBed.code}</strong>
                </p>
              </div>
            </div>

            {selectedBed.tenancyId ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[var(--glass-border)] p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Current Tenant</span>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {selectedBed.tenantName}
                      </span>
                      {selectedBed.tenantId && selectedBed.tenancyId && (
                        <TenantActionsMenu
                          tenant={{
                            tenancyId: selectedBed.tenancyId,
                            tenantId: selectedBed.tenantId,
                            tenantCode: selectedBed.tenantCode || undefined,
                            fullLegalName: selectedBed.tenantName || "Resident",
                            status: selectedBed.tenancyStatus || "ACTIVE",
                            bedCode: selectedBed.code,
                          }}
                          onChanged={() => void loadRooms()}
                          onDeleted={() => {
                            setSelectedBedId(null);
                            void loadRooms();
                          }}
                        />
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-secondary)]">Joining Date</span>
                    <span className="font-medium text-[var(--text-primary)]">
                      {selectedBed.joiningDate ? formatIndianDate(selectedBed.joiningDate) : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-secondary)]">Next Rent Due</span>
                    <span className="font-medium text-[var(--text-primary)]">
                      {selectedBed.nextRentDueDate
                        ? formatIndianDate(selectedBed.nextRentDueDate)
                        : "Settled"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-[var(--glass-border)] pt-2.5">
                    <span className="text-[var(--text-secondary)]">Pending Rent</span>
                    <MoneyText paise={selectedBed.pendingRentPaise} className="font-semibold" />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text-secondary)]">Pending Electricity</span>
                    <MoneyText paise={selectedBed.pendingElectricityPaise} className="font-semibold" />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  <Link
                    href={`/tenants/${selectedBed.tenancyId}`}
                    className="glass-button-primary flex h-10 items-center justify-center gap-2 text-xs font-semibold"
                  >
                    <BedDouble className="h-4 w-4" aria-hidden="true" />
                    Open Tenant Profile &amp; Ledger
                  </Link>
                  <Link
                    href={`/rent-payments?action=record&tenancyId=${selectedBed.tenancyId}`}
                    className="glass-button-secondary flex h-10 items-center justify-center gap-2 text-xs font-medium"
                  >
                    <CreditCard className="h-4 w-4" aria-hidden="true" />
                    Record Payment
                  </Link>
                  <button
                    type="button"
                    disabled={vacantBeds.length === 0}
                    onClick={() => {
                      const src = selectedBed;
                      setSelectedBedId(null);
                      setTransferBedSource(src);
                      setTargetBedId(vacantBeds[0]?.id || "");
                    }}
                    className="glass-button-secondary flex h-10 items-center justify-center gap-2 text-xs font-medium disabled:opacity-45"
                  >
                    <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
                    Transfer to Vacant Cot ({vacantBeds.length} available)
                  </button>
                  <Link
                    href="/checkout"
                    className="glass-button-secondary flex h-10 items-center justify-center gap-2 text-xs font-medium"
                  >
                    <Clock className="h-4 w-4" aria-hidden="true" />
                    Notice &amp; Checkout
                  </Link>
                </div>
              </div>
            ) : selectedBed.reservation ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[var(--glass-border)] p-4 space-y-2 text-xs">
                  <p className="font-semibold text-sm text-[var(--text-primary)]">
                    Reserved for {selectedBed.reservation.applicantName}
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    Expected Joining Date:{" "}
                    {formatIndianDate(selectedBed.reservation.expectedJoiningDate)}
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-2.5">
                  <Link
                    href={`/onboarding?bedId=${selectedBed.id}`}
                    className="glass-button-primary flex h-10 items-center justify-center gap-2 text-xs font-semibold"
                  >
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    Complete Tenant Onboarding
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      const id = selectedBed.id;
                      setSelectedBedId(null);
                      setCancelReserveBedId(id);
                    }}
                    className="glass-button-secondary flex h-10 items-center justify-center gap-2 text-xs font-medium text-[var(--danger-ink)]"
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    Cancel Reservation
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {selectedBed.rawBedStatus === "VACANT" && (
                  <>
                    <Link
                      href={`/onboarding?bedId=${selectedBed.id}`}
                      className="glass-button-primary flex h-10 items-center justify-center gap-2 text-xs font-semibold"
                    >
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      Allocate Cot (Onboard Tenant)
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedBed;
                        setSelectedBedId(null);
                        setReserveBed(target);
                      }}
                      className="glass-button-secondary flex h-10 w-full items-center justify-center gap-2 text-xs font-medium"
                    >
                      <CalendarClock className="h-4 w-4" aria-hidden="true" />
                      Reserve Cot for Incoming Applicant
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const target = selectedBed;
                    setSelectedBedId(null);
                    setMaintenanceBed(target);
                  }}
                  className="glass-button-secondary flex h-10 w-full items-center justify-center gap-2 text-xs font-medium"
                >
                  {selectedBed.rawBedStatus === "UNDER_MAINTENANCE" ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-[var(--success-ink)]" aria-hidden="true" />
                      End Maintenance &amp; Mark Vacant
                    </>
                  ) : (
                    <>
                      <Wrench className="h-4 w-4" aria-hidden="true" />
                      Mark Cot Under Maintenance
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </SideDrawer>

      {/* Reserve Modal */}
      <ModalDialog
        open={Boolean(reserveBed)}
        onClose={() => {
          setReserveBed(null);
          setReserveErrors({});
        }}
        title={`Reserve Cot ${reserveBed?.code ?? ""}`}
        subtitle="Hold this vacant cot for an incoming tenant"
      >
        <form
          ref={reserveFormRef}
          noValidate
          onSubmit={handleReserveSubmit}
          className="space-y-4"
        >
          <FormErrorSummary
            errors={Object.entries(reserveErrors).map(([field, message]) => ({
              field,
              label:
                field === "applicantName"
                  ? "Applicant Name"
                  : field === "applicantPhone"
                    ? "Mobile Number"
                    : "Expected Joining Date",
              message,
            }))}
          />
          <div>
            <label htmlFor="res-name" className="mb-1.5 block text-xs font-medium">
              Applicant Name *
            </label>
            <input
              id="res-name"
              data-field="applicantName"
              value={applicantName}
              onChange={(e) => {
                setApplicantName(e.target.value);
                if (reserveErrors.applicantName)
                  setReserveErrors((p) => ({ ...p, applicantName: "" }));
              }}
              className={`glass-input h-10 w-full px-3 text-sm ${
                reserveErrors.applicantName ? "!border-[#B81D1D]" : ""
              }`}
            />
            <InlineFieldError message={reserveErrors.applicantName} />
          </div>
          <div>
            <label htmlFor="res-phone" className="mb-1.5 block text-xs font-medium">
              Mobile Number *
            </label>
            <input
              id="res-phone"
              data-field="applicantPhone"
              type="tel"
              inputMode="numeric"
              value={applicantPhone}
              onChange={(e) => {
                setApplicantPhone(e.target.value);
                if (reserveErrors.applicantPhone)
                  setReserveErrors((p) => ({ ...p, applicantPhone: "" }));
              }}
              placeholder="98XXXXXXXX"
              className={`glass-input h-10 w-full px-3 text-sm ${
                reserveErrors.applicantPhone ? "!border-[#B81D1D]" : ""
              }`}
            />
            <InlineFieldError message={reserveErrors.applicantPhone} />
          </div>
          <div>
            <label htmlFor="res-date" className="mb-1.5 block text-xs font-medium">
              Expected Joining Date *
            </label>
            <input
              id="res-date"
              data-field="expectedJoiningDate"
              type="date"
              value={expectedJoiningDate}
              onChange={(e) => setExpectedJoiningDate(e.target.value)}
              className="glass-input h-10 w-full px-3 text-sm"
            />
            <InlineFieldError message={reserveErrors.expectedJoiningDate} />
          </div>
          <div>
            <label htmlFor="res-notes" className="mb-1.5 block text-xs font-medium">
              Notes (Optional)
            </label>
            <textarea
              id="res-notes"
              rows={2}
              value={reserveNotes}
              onChange={(e) => setReserveNotes(e.target.value)}
              className="glass-input w-full p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReserveBed(null)}
              className="glass-button-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="glass-button-primary px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              {submitting ? "Reserving cot..." : "Confirm Reservation"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Transfer Modal */}
      <ModalDialog
        open={Boolean(transferBedSource)}
        onClose={() => {
          setTransferBedSource(null);
          setTransferErrors({});
        }}
        title={`Transfer ${transferBedSource?.tenantName ?? ""}`}
        subtitle={`From ${transferBedSource?.code ?? ""} · Preserves joining-date rent cycle and 6-month lock-in`}
      >
        <form
          ref={transferFormRef}
          noValidate
          onSubmit={handleTransferSubmit}
          className="space-y-4"
        >
          <FormErrorSummary
            errors={Object.entries(transferErrors).map(([field, message]) => ({
              field,
              label:
                field === "targetBedId"
                  ? "Destination Cot"
                  : field === "transferDate"
                    ? "Transfer Date"
                    : "Transfer Reason",
              message,
            }))}
          />
          <div>
            <label htmlFor="tr-target" className="mb-1.5 block text-xs font-medium">
              Destination Vacant Cot *
            </label>
            <select
              id="tr-target"
              data-field="targetBedId"
              value={targetBedId}
              onChange={(e) => setTargetBedId(e.target.value)}
              className="glass-input h-10 w-full px-3 text-sm"
            >
              {vacantBeds.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.roomName} — {b.code}
                </option>
              ))}
            </select>
            <InlineFieldError message={transferErrors.targetBedId} />
          </div>
          <div>
            <label htmlFor="tr-date" className="mb-1.5 block text-xs font-medium">
              Transfer Date *
            </label>
            <input
              id="tr-date"
              data-field="transferDate"
              type="date"
              value={transferDate}
              onChange={(e) => setTransferDate(e.target.value)}
              className="glass-input h-10 w-full px-3 text-sm"
            />
            <InlineFieldError message={transferErrors.transferDate} />
          </div>
          <div>
            <label htmlFor="tr-reason" className="mb-1.5 block text-xs font-medium">
              Reason *
            </label>
            <input
              id="tr-reason"
              data-field="transferReason"
              value={transferReason}
              onChange={(e) => {
                setTransferReason(e.target.value);
                if (transferErrors.transferReason)
                  setTransferErrors((p) => ({ ...p, transferReason: "" }));
              }}
              placeholder="e.g. Tenant requested window cot"
              className={`glass-input h-10 w-full px-3 text-sm ${
                transferErrors.transferReason ? "!border-[#B81D1D]" : ""
              }`}
            />
            <InlineFieldError message={transferErrors.transferReason} />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTransferBedSource(null)}
              className="glass-button-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="glass-button-primary px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              {submitting ? "Transferring cot..." : "Confirm Transfer"}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(cancelReserveBedId)}
        onClose={() => setCancelReserveBedId(null)}
        onConfirm={() => {
          if (cancelReserveBedId) void handleCancelReservation(cancelReserveBedId);
        }}
        loading={submitting}
        title="Cancel Cot Reservation"
        message="Release this cot reservation and mark the cot back to Vacant?"
        consequences={[
          "Incoming applicant hold is cancelled immediately.",
          "Cot becomes available for onboarding or new reservation.",
        ]}
        confirmLabel="Release Reservation"
        destructive
      />

      <ConfirmDialog
        open={Boolean(maintenanceBed)}
        onClose={() => setMaintenanceBed(null)}
        onConfirm={() => {
          if (maintenanceBed) void handleToggleMaintenance(maintenanceBed);
        }}
        loading={submitting}
        title={
          maintenanceBed?.rawBedStatus === "UNDER_MAINTENANCE"
            ? `End Maintenance for ${maintenanceBed.code}`
            : `Mark ${maintenanceBed?.code ?? ""} Under Maintenance`
        }
        message={
          maintenanceBed?.rawBedStatus === "UNDER_MAINTENANCE"
            ? "Restore this cot to Vacant status so it can be allocated to a tenant?"
            : "Temporarily block new tenant onboarding or reservations on this cot?"
        }
        confirmLabel={
          maintenanceBed?.rawBedStatus === "UNDER_MAINTENANCE"
            ? "Mark Vacant"
            : "Mark Under Maintenance"
        }
      />
    </div>
  );
}
