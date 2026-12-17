"use client";

import React, { useEffect, useState } from "react";
import { Plus, Wrench } from "lucide-react";
import {
  Card,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { toast } from "sonner";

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

  async function loadAll() {
    try {
      const [mRes, iRes] = await Promise.all([
        fetch("/api/maintenance"),
        fetch("/api/inventory"),
      ]);
      const [mJson, iJson] = await Promise.all([mRes.json(), iRes.json()]);
      setRequests(mJson.requests || []);
      setItems(iJson.items || []);
    } catch {
      toast.error("Failed to load maintenance & inventory");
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
    const res = await fetch("/api/maintenance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        issueDescription,
        reportedDate: todayIST(),
        priority,
        assignedTo: assignedTo || null,
      }),
    });
    if (res.ok) {
      toast.success("Maintenance request added");
      setReqOpen(false);
      setIssueDescription("");
      loadAll();
    } else {
      toast.error("Failed to add request");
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
    if (res.ok) {
      toast.success("Status updated");
      loadAll();
    }
  }

  async function handleAddInventory(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category: invCat,
        name: invName,
        assetTag: invTag || null,
        condition: "GOOD",
      }),
    });
    if (res.ok) {
      toast.success("Inventory item added");
      setInvOpen(false);
      setInvName("");
      setInvTag("");
      loadAll();
    }
  }

  if (loading) return <SkeletonBlock className="h-64" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Maintenance & Asset Inventory"
        subtitle="Track apartment repairs and the 8-cot property inventory (beds, mattresses, fans, cupboards, appliances)"
        actions={
          <>
            <button type="button" onClick={() => setInvOpen(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Asset
            </button>
            <button type="button" onClick={() => setReqOpen(true)} className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold">
              <Wrench className="h-3.5 w-3.5" aria-hidden="true" /> Log Repair Request
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-base font-semibold">Maintenance Requests</h2>
          {requests.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No maintenance requests logged.</p>
          ) : (
            <div className="space-y-2.5">
              {requests.map((r) => (
                <div key={r.id} className="rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">{r.issueDescription}</span>
                    <StatusBadge label={r.status} variant={statusToVariant(r.status)} />
                  </div>
                  <p className="mt-1 text-[var(--text-secondary)]">
                    Reported {formatIndianDate(r.reportedDate)} • Priority: {r.priority} {r.assignedTo ? `• ${r.assignedTo}` : ""}
                  </p>
                  {r.status !== "COMPLETED" && (
                    <div className="mt-2 flex gap-2">
                      <button type="button" onClick={() => updateRequestStatus(r.id, "IN_PROGRESS")} className="rounded-lg border border-[var(--border-subtle)] px-2 py-1">In Progress</button>
                      <button type="button" onClick={() => updateRequestStatus(r.id, "COMPLETED")} className="rounded-lg bg-emerald-600 px-2 py-1 text-white">Complete</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 text-base font-semibold">Property Inventory</h2>
          {items.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No inventory assets tracked yet.</p>
          ) : (
            <div className="space-y-2">
              {items.map((i) => (
                <div key={i.id} className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                  <div>
                    <p className="font-semibold text-sm">{i.name}</p>
                    <p className="text-[var(--text-secondary)]">{i.category} {i.assetTag ? `• ${i.assetTag}` : ""}</p>
                  </div>
                  <StatusBadge label={i.condition} variant={i.condition === "GOOD" ? "success" : "warning"} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <ModalDialog open={reqOpen} onClose={() => setReqOpen(false)} title="Log Maintenance Request">
        <form onSubmit={handleAddRequest} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Issue Description *</label>
            <textarea required rows={2} value={issueDescription} onChange={(e) => setIssueDescription(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Assigned Person / Vendor</label>
              <input value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReqOpen(false)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancel</button>
            <button type="submit" className="btn-primary px-4 py-2 text-sm font-semibold">Save Request</button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={invOpen} onClose={() => setInvOpen(false)} title="Add Property Asset">
        <form onSubmit={handleAddInventory} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Category</label>
            <select value={invCat} onChange={(e) => setInvCat(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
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
            <input required value={invName} onChange={(e) => setInvName(e.target.value)} placeholder="e.g. Steel Cot R1-B1" className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Asset Tag</label>
            <input value={invTag} onChange={(e) => setInvTag(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setInvOpen(false)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancel</button>
            <button type="submit" className="btn-primary px-4 py-2 text-sm font-semibold">Add Asset</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
