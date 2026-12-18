"use client";

import React, { useEffect, useState } from "react";
import { Plus, Wrench } from "lucide-react";
import {
  EmptyState,
  GlassCard,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { InlineFieldError, notify } from "@/components/ui/feedback";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { fromCaughtError, readApiResponse } from "@/lib/errors/client-errors";

export default function MaintenancePage() {
  const [requests, setRequests] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [reqOpen, setReqOpen] = useState(false);
  const [invOpen, setInvOpen] = useState(false);

  const [issueDescription, setIssueDescription] = useState("");
  const [priority, setPriority] = useState("MEDIUM");
  const [assignedTo, setAssignedTo] = useState("");

  const [invCat, setInvCat] = useState("BED");
  const [invName, setInvName] = useState("");
  const [invTag, setInvTag] = useState("");
  const [reqError, setReqError] = useState("");
  const [invError, setInvError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function loadAll() {
    try {
      const [mRes, iRes] = await Promise.all([
        fetch("/api/maintenance", { cache: "no-store" }),
        fetch("/api/inventory", { cache: "no-store" }),
      ]);
      const [mParsed, iParsed] = await Promise.all([
        readApiResponse<{ requests: any[] }>(mRes),
        readApiResponse<{ items: any[] }>(iRes),
      ]);
      if (!mParsed.ok || !iParsed.ok) {
        notify.error("Could not load maintenance & inventory");
        return;
      }
      setRequests(mParsed.data.requests || []);
      setItems(iParsed.data.items || []);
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
      if (active) void loadAll();
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleAddRequest(e: React.FormEvent) {
    e.preventDefault();
    if (issueDescription.trim().length < 3) {
      setReqError("Describe the maintenance issue (at least 3 characters).");
      return;
    }
    setReqError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          issueDescription: issueDescription.trim(),
          reportedDate: todayIST(),
          priority,
          assignedTo: assignedTo || null,
        }),
      });
      const parsed = await readApiResponse(res, "Unable to save maintenance request.");
      if (parsed.ok) {
        notify.success("Maintenance request added");
        setReqOpen(false);
        setIssueDescription("");
        await loadAll();
      } else {
        notify.error(parsed.error.title, parsed.error.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function updateRequestStatus(id: string, status: string) {
    const res = await fetch("/api/maintenance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id,
        status,
        completionDate: status === "COMPLETED" ? todayIST() : null,
      }),
    });
    const parsed = await readApiResponse(res, "Unable to update request status.");
    if (parsed.ok) {
      notify.success("Status updated");
      await loadAll();
    } else {
      notify.error(parsed.error.title, parsed.error.message);
    }
  }

  async function handleAddInventory(e: React.FormEvent) {
    e.preventDefault();
    if (invName.trim().length < 2) {
      setInvError("Enter the asset or item name.");
      return;
    }
    setInvError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: invCat,
          name: invName.trim(),
          assetTag: invTag || null,
          condition: "GOOD",
        }),
      });
      const parsed = await readApiResponse(res, "Unable to add inventory item.");
      if (parsed.ok) {
        notify.success("Inventory item added");
        setInvOpen(false);
        setInvName("");
        setInvTag("");
        await loadAll();
      } else {
        notify.error(parsed.error.title, parsed.error.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <SkeletonBlock className="h-64" />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Repairs & Assets"
        title="Maintenance & Asset Inventory"
        subtitle="Track apartment repairs and property inventory (cots, mattresses, fans, cupboards, and appliances)."
        actions={
          <>
            <button
              type="button"
              onClick={() => setInvOpen(true)}
              className="glass-button-secondary inline-flex h-10 items-center gap-1.5 px-3.5 text-xs font-medium"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Asset
            </button>
            <button
              type="button"
              onClick={() => setReqOpen(true)}
              className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold"
            >
              <Wrench className="h-3.5 w-3.5" aria-hidden="true" /> Log Repair Request
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <GlassCard>
          <SectionHeader title="Maintenance Requests" />
          <div className="mt-4">
            {requests.length === 0 ? (
              <EmptyState
                icon={<Wrench className="h-6 w-6" aria-hidden="true" />}
                title="No maintenance requests logged"
                description="Log plumbing, electrical, or furniture repairs and track progress to completion."
              />
            ) : (
              <div className="space-y-2.5">
                {requests.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{r.issueDescription}</span>
                      <StatusBadge label={r.status} variant={statusToVariant(r.status)} />
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      Reported {formatIndianDate(r.reportedDate)} · Priority: {r.priority}{" "}
                      {r.assignedTo ? `· ${r.assignedTo}` : ""}
                    </p>
                    {r.status !== "COMPLETED" && (
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          onClick={() => updateRequestStatus(r.id, "IN_PROGRESS")}
                          className="glass-button-secondary px-2.5 py-1 text-xs"
                        >
                          In Progress
                        </button>
                        <button
                          type="button"
                          onClick={() => updateRequestStatus(r.id, "COMPLETED")}
                          className="rounded-lg bg-[#08704F] px-2.5 py-1 text-xs font-medium text-white"
                        >
                          Complete
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </GlassCard>

        <GlassCard>
          <SectionHeader title="Property Inventory" />
          <div className="mt-4">
            {items.length === 0 ? (
              <EmptyState
                icon={<Plus className="h-6 w-6" aria-hidden="true" />}
                title="No inventory assets tracked"
                description="Record beds, mattresses, fans, and appliances across the 3 accommodation areas."
              />
            ) : (
              <div className="space-y-2">
                {items.map((i) => (
                  <div
                    key={i.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-xs"
                  >
                    <div>
                      <p className="text-sm font-semibold">{i.name}</p>
                      <p className="text-[var(--text-secondary)]">
                        {i.category} {i.assetTag ? `· ${i.assetTag}` : ""}
                      </p>
                    </div>
                    <StatusBadge
                      label={i.condition}
                      variant={i.condition === "GOOD" ? "success" : "warning"}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </GlassCard>
      </div>

      <ModalDialog open={reqOpen} onClose={() => { setReqOpen(false); setReqError(""); }} title="Log Maintenance Request">
        <form noValidate onSubmit={handleAddRequest} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Issue Description *</label>
            <textarea
              rows={2}
              value={issueDescription}
              onChange={(e) => {
                setIssueDescription(e.target.value);
                if (reqError) setReqError("");
              }}
              className={`glass-input w-full p-3 text-sm ${
                reqError ? "!border-[#B81D1D]" : ""
              }`}
            />
            <InlineFieldError message={reqError} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Assigned Person / Vendor</label>
              <input
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReqOpen(false)}
              className="glass-button-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button type="submit" className="glass-button-primary px-4 py-2 text-sm font-semibold">
              Save Request
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={invOpen} onClose={() => { setInvOpen(false); setInvError(""); }} title="Add Property Asset">
        <form noValidate onSubmit={handleAddInventory} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Category</label>
            <select
              value={invCat}
              onChange={(e) => setInvCat(e.target.value)}
              className="glass-input h-10 w-full px-3 text-sm"
            >
              <option value="BED">Bed / Cot</option>
              <option value="MATTRESS">Mattress</option>
              <option value="FAN">Fan</option>
              <option value="CUPBOARD">Cupboard</option>
              <option value="APPLIANCE">Appliance</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Item Name *</label>
            <input
              value={invName}
              onChange={(e) => {
                setInvName(e.target.value);
                if (invError) setInvError("");
              }}
              placeholder="e.g. Steel Cot R1-B1"
              className={`glass-input h-10 w-full px-3 text-sm ${
                invError ? "!border-[#B81D1D]" : ""
              }`}
            />
            <InlineFieldError message={invError} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Asset Tag</label>
            <input
              value={invTag}
              onChange={(e) => setInvTag(e.target.value)}
              className="glass-input h-10 w-full px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setInvOpen(false)}
              className="glass-button-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="glass-button-primary px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              {submitting ? "Adding..." : "Add Asset"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
