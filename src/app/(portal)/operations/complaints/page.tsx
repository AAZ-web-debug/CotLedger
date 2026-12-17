"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Plus } from "lucide-react";
import {
  Card,
  EmptyState,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { toast } from "sonner";

export default function ComplaintsPage() {
  const [complaints, setComplaints] = useState<any[]>([]);
  const [tenancies, setTenancies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  const [tenancyId, setTenancyId] = useState("");
  const [complaintDate, setComplaintDate] = useState(todayIST());
  const [source, setSource] = useState("ROOMMATE");
  const [category, setCategory] = useState("NOISE");
  const [severity, setSeverity] = useState("MEDIUM");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function loadAll() {
    try {
      const [cRes, bRes] = await Promise.all([
        fetch("/api/complaints"),
        fetch("/api/billing"),
      ]);
      const [cJson, bJson] = await Promise.all([cRes.json(), bRes.json()]);
      setComplaints(cJson.complaints || []);
      const active = bJson.activeTenancies || [];
      setTenancies(active);
      if (!tenancyId && active[0]) setTenancyId(active[0].tenancyId);
    } catch {
      toast.error("Failed to load complaints");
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/complaints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenancyId,
          complaintDate,
          source,
          category,
          severity,
          description,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success("Complaint recorded");
      setOpen(false);
      setDescription("");
      loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function updateStatus(id: string, status: string) {
    const actionTaken = window.prompt(`Action / note for status ${status}:`, "") || null;
    const res = await fetch("/api/complaints", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status, actionTaken }),
    });
    if (res.ok) {
      toast.success("Complaint status updated");
      loadAll();
    } else {
      toast.error("Update failed");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Complaints & Incidents"
        subtitle="Track roommate/society complaints, formal warnings, and owner-reviewed termination requests"
        actions={
          <button type="button" onClick={() => setOpen(true)} disabled={tenancies.length === 0} className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Record Complaint
          </button>
        }
      />

      {loading ? (
        <SkeletonBlock className="h-60" />
      ) : complaints.length === 0 ? (
        <EmptyState
          icon={<AlertTriangle className="h-6 w-6" />}
          title="No complaints recorded"
          description="Serious roommate or society complaints can be tracked here with warning history and owner review."
        />
      ) : (
        <div className="space-y-3">
          {complaints.map((c) => (
            <Card key={c.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold">
                      {c.tenantName} ({c.bedCode}) • {c.category.replace(/_/g, " ")}
                    </h2>
                    <StatusBadge label={c.severity} variant={statusToVariant(c.severity)} />
                    <StatusBadge label={c.status.replace(/_/g, " ")} variant={statusToVariant(c.status)} />
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {formatIndianDate(c.complaintDate)} • Source: {c.source}
                  </p>
                  <p className="mt-2 text-sm text-[var(--text-primary)]">{c.description}</p>
                  {c.actionTaken && (
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">Action: {c.actionTaken}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => updateStatus(c.id, "WARNING_ISSUED")} className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs">
                    Issue Warning
                  </button>
                  <button type="button" onClick={() => updateStatus(c.id, "TERMINATION_REQUESTED")} className="rounded-lg border border-red-500/30 px-2.5 py-1 text-xs text-red-600">
                    Request Termination Review
                  </button>
                  <button type="button" onClick={() => updateStatus(c.id, "RESOLVED")} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs text-white">
                    Resolve
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ModalDialog open={open} onClose={() => setOpen(false)} title="Record Complaint / Incident">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Tenant *</label>
            <select value={tenancyId} onChange={(e) => setTenancyId(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
              {tenancies.map((t) => (
                <option key={t.tenancyId} value={t.tenancyId}>{t.tenantName} ({t.bedCode})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Date</label>
              <input type="date" value={complaintDate} onChange={(e) => setComplaintDate(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Source</label>
              <select value={source} onChange={(e) => setSource(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
                <option value="ROOMMATE">Roommate</option>
                <option value="SOCIETY">Society</option>
                <option value="NEIGHBOUR">Neighbour</option>
                <option value="OWNER">Owner</option>
                <option value="FAMILY_MEMBER">Family Member</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
                <option value="NOISE">Noise</option>
                <option value="CLEANLINESS">Cleanliness</option>
                <option value="MISCONDUCT">Misconduct</option>
                <option value="DAMAGE">Damage</option>
                <option value="SAFETY_CONCERN">Safety Concern</option>
                <option value="SOCIETY_RULE_VIOLATION">Society Rule Violation</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Severity</label>
              <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm">
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Description *</label>
            <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary px-4 py-2 text-sm font-semibold">Submit Complaint</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
