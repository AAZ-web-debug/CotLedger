"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRightLeft,
  BedDouble,
  CalendarClock,
  UserPlus,
  Wrench,
  XCircle,
} from "lucide-react";
import {
  Card,
  MoneyText,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { toast } from "sonner";

interface BedItem {
  id: string;
  code: string;
  label: string;
  roomCode: string;
  roomName: string;
  status: string;
  rawBedStatus: string;
  tenancyId: string | null;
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

export default function RoomsPage() {
  const [data, setData] = useState<RoomsData | null>(null);
  const [loading, setLoading] = useState(true);

  // Reserve Modal
  const [reserveBed, setReserveBed] = useState<BedItem | null>(null);
  const [applicantName, setApplicantName] = useState("");
  const [applicantPhone, setApplicantPhone] = useState("");
  const [expectedJoiningDate, setExpectedJoiningDate] = useState(todayIST());
  const [reserveNotes, setReserveNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Transfer Modal
  const [transferBedSource, setTransferBedSource] = useState<BedItem | null>(null);
  const [targetBedId, setTargetBedId] = useState("");
  const [transferDate, setTransferDate] = useState(todayIST());
  const [transferReason, setTransferReason] = useState("");

  async function loadRooms() {
    try {
      const res = await fetch("/api/rooms");
      if (!res.ok) throw new Error("Failed to load rooms");
      setData(await res.json());
    } catch {
      toast.error("Could not load rooms & cots");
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

  async function handleToggleMaintenance(bed: BedItem) {
    const underMaintenance = bed.rawBedStatus !== "UNDER_MAINTENANCE";
    try {
      const res = await fetch(`/api/beds/${bed.id}/maintenance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          underMaintenance,
          notes: underMaintenance ? "Marked under maintenance" : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success(
        underMaintenance
          ? `${bed.code} marked under maintenance`
          : `${bed.code} marked vacant`
      );
      loadRooms();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update bed status");
    }
  }

  async function handleReserveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reserveBed) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/beds/${reserveBed.id}/reserve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicantName,
          applicantPhone,
          expectedJoiningDate,
          notes: reserveNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success(`Cot ${reserveBed.code} reserved for ${applicantName}`);
      setReserveBed(null);
      setApplicantName("");
      setApplicantPhone("");
      setReserveNotes("");
      loadRooms();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reserve cot");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelReservation(bedId: string) {
    try {
      const res = await fetch(`/api/beds/${bedId}/reserve`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to cancel reservation");
      toast.success("Reservation cancelled and cot marked vacant");
      loadRooms();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    }
  }

  async function handleTransferSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!transferBedSource?.tenancyId) return;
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
            reason: transferReason,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success(
        `${transferBedSource.tenantName} transferred without altering rental cycle or lock-in`
      );
      setTransferBedSource(null);
      setTransferReason("");
      loadRooms();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Transfer failed");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-12 w-72" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <SkeletonBlock className="h-64" />
          <SkeletonBlock className="h-64" />
          <SkeletonBlock className="h-64" />
        </div>
      </div>
    );
  }

  const vacantBeds = data.beds.filter((b) => b.rawBedStatus === "VACANT");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rooms & Cots"
        subtitle="2 BHK Residential Apartment • 3 accommodation areas • 8 rentable cots (₹2,000/cot)"
        actions={
          <Link href="/onboarding" className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold">
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Onboard Tenant
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {data.rooms.map((room) => {
          const roomBeds = data.beds.filter((b) => b.roomCode === room.code);
          return (
            <Card key={room.id} className="p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    {room.name}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {room.capacity} cots
                  </p>
                </div>
                <StatusBadge
                  label={`${roomBeds.filter((b) => b.tenancyId).length}/${room.capacity} occupied`}
                  variant="info"
                />
              </div>

              <div className="space-y-3">
                {roomBeds.map((bed) => (
                  <div
                    key={bed.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <BedDouble className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {bed.code}
                        </span>
                      </div>
                      <StatusBadge
                        label={bed.status.replace(/_/g, " ")}
                        variant={statusToVariant(bed.status)}
                      />
                    </div>

                    {bed.tenancyId ? (
                      <div className="mt-2.5 space-y-1.5 text-xs">
                        <Link
                          href={`/tenants/${bed.tenancyId}`}
                          className="block text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
                        >
                          {bed.tenantName}
                        </Link>
                        <p className="text-[var(--text-secondary)]">
                          Joined: {bed.joiningDate ? formatIndianDate(bed.joiningDate) : "—"}
                        </p>
                        <p className="text-[var(--text-secondary)]">
                          Next due: {bed.nextRentDueDate ? formatIndianDate(bed.nextRentDueDate) : "Settled"}
                        </p>
                        <div className="flex flex-wrap gap-3 pt-1">
                          <span>
                            Pending Rent:{" "}
                            <strong className="text-[var(--text-primary)]">
                              <MoneyText paise={bed.pendingRentPaise} />
                            </strong>
                          </span>
                          <span>
                            Electricity:{" "}
                            <strong className="text-[var(--text-primary)]">
                              <MoneyText paise={bed.pendingElectricityPaise} />
                            </strong>
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2 pt-1">
                          <Link
                            href={`/tenants/${bed.tenancyId}`}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--bg-elevated)]"
                          >
                            View Profile
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              setTransferBedSource(bed);
                              setTargetBedId(vacantBeds[0]?.id || "");
                            }}
                            disabled={vacantBeds.length === 0}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                          >
                            <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
                            Transfer
                          </button>
                        </div>
                      </div>
                    ) : bed.reservation ? (
                      <div className="mt-2.5 space-y-1.5 text-xs">
                        <p className="font-medium text-[var(--text-primary)]">
                          Reserved: {bed.reservation.applicantName}
                        </p>
                        <p className="text-[var(--text-secondary)]">
                          Expected joining: {formatIndianDate(bed.reservation.expectedJoiningDate)}
                        </p>
                        <div className="flex gap-2 pt-1">
                          <Link
                            href={`/onboarding?bedId=${bed.id}`}
                            className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            Complete Onboarding
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleCancelReservation(bed.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-medium text-red-600"
                          >
                            <XCircle className="h-3 w-3" aria-hidden="true" />
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {bed.rawBedStatus === "VACANT" && (
                          <>
                            <Link
                              href={`/onboarding?bedId=${bed.id}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                            >
                              <UserPlus className="h-3 w-3" aria-hidden="true" />
                              Allocate
                            </Link>
                            <button
                              type="button"
                              onClick={() => setReserveBed(bed)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-elevated)]"
                            >
                              <CalendarClock className="h-3 w-3" aria-hidden="true" />
                              Reserve
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleMaintenance(bed)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-elevated)]"
                        >
                          <Wrench className="h-3 w-3" aria-hidden="true" />
                          {bed.rawBedStatus === "UNDER_MAINTENANCE"
                            ? "End Maintenance"
                            : "Maintenance"}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Occupancy History */}
      <Card>
        <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">
          Bed Occupancy History
        </h2>
        {data.occupancyHistory.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            No occupancy history recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                  <th scope="col" className="pb-2 font-medium">Cot</th>
                  <th scope="col" className="pb-2 font-medium">Tenant</th>
                  <th scope="col" className="pb-2 font-medium">Start Date</th>
                  <th scope="col" className="pb-2 font-medium">End Date</th>
                  <th scope="col" className="pb-2 font-medium">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {data.occupancyHistory.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2 font-medium">{h.bedCode}</td>
                    <td className="py-2">
                      <Link href={`/tenants/${h.tenancyId}`} className="text-blue-600 hover:underline dark:text-blue-400">
                        {h.tenantName}
                      </Link>
                    </td>
                    <td className="py-2 text-xs text-[var(--text-secondary)]">{formatIndianDate(h.startDate)}</td>
                    <td className="py-2 text-xs text-[var(--text-secondary)]">
                      {h.endDate ? formatIndianDate(h.endDate) : "Active"}
                    </td>
                    <td className="py-2 text-xs text-[var(--text-secondary)]">{h.transferReason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Reserve Modal */}
      <ModalDialog
        open={Boolean(reserveBed)}
        onClose={() => setReserveBed(null)}
        title={`Reserve Cot ${reserveBed?.code ?? ""}`}
        subtitle="Hold this vacant cot for an incoming tenant"
      >
        <form onSubmit={handleReserveSubmit} className="space-y-4">
          <div>
            <label htmlFor="res-name" className="mb-1 block text-xs font-medium">
              Applicant Name *
            </label>
            <input
              id="res-name"
              required
              value={applicantName}
              onChange={(e) => setApplicantName(e.target.value)}
              className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="res-phone" className="mb-1 block text-xs font-medium">
              Mobile Number *
            </label>
            <input
              id="res-phone"
              type="tel"
              inputMode="numeric"
              required
              value={applicantPhone}
              onChange={(e) => setApplicantPhone(e.target.value)}
              placeholder="98XXXXXXXX"
              className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="res-date" className="mb-1 block text-xs font-medium">
              Expected Joining Date *
            </label>
            <input
              id="res-date"
              type="date"
              required
              value={expectedJoiningDate}
              onChange={(e) => setExpectedJoiningDate(e.target.value)}
              className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="res-notes" className="mb-1 block text-xs font-medium">
              Notes
            </label>
            <textarea
              id="res-notes"
              rows={2}
              value={reserveNotes}
              onChange={(e) => setReserveNotes(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReserveBed(null)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary px-4 py-2 text-sm font-semibold">
              {submitting ? "Reserving..." : "Confirm Reservation"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Transfer Modal */}
      <ModalDialog
        open={Boolean(transferBedSource)}
        onClose={() => setTransferBedSource(null)}
        title={`Transfer ${transferBedSource?.tenantName ?? ""}`}
        subtitle={`From ${transferBedSource?.code ?? ""} • Preserves joining-date rent cycle and 6-month lock-in`}
      >
        <form onSubmit={handleTransferSubmit} className="space-y-4">
          <div>
            <label htmlFor="tr-target" className="mb-1 block text-xs font-medium">
              Destination Vacant Cot *
            </label>
            <select
              id="tr-target"
              required
              value={targetBedId}
              onChange={(e) => setTargetBedId(e.target.value)}
              className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm"
            >
              {vacantBeds.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.roomName} — {b.code}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tr-date" className="mb-1 block text-xs font-medium">
              Transfer Date *
            </label>
            <input
              id="tr-date"
              type="date"
              required
              value={transferDate}
              onChange={(e) => setTransferDate(e.target.value)}
              className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="tr-reason" className="mb-1 block text-xs font-medium">
              Reason *
            </label>
            <input
              id="tr-reason"
              required
              minLength={3}
              value={transferReason}
              onChange={(e) => setTransferReason(e.target.value)}
              placeholder="e.g. Tenant requested window cot"
              className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTransferBedSource(null)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary px-4 py-2 text-sm font-semibold">
              {submitting ? "Transferring..." : "Confirm Transfer"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
