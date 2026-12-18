"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Plus } from "lucide-react";
import {
  EmptyState,
  GlassCard,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { ModalDialog, ReasonPromptDialog } from "@/components/ui/modal-dialog";
import { InlineFieldError, notify } from "@/components/ui/feedback";
import {
  DocumentUploadZone,
  type ManagedDocumentItem,
  xhrUploadTenantDocument,
} from "@/components/documents/document-uploader";
import { formatIndianDate, todayIST } from "@/lib/dates/calendar";
import { fromCaughtError, readApiResponse } from "@/lib/errors/client-errors";

export default function ComplaintsPage() {
  const [complaints, setComplaints] = useState<Array<Record<string, unknown>>>([]);
  const [tenancies, setTenancies] = useState<
    Array<{ tenancyId: string; tenantName: string; bedCode: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  const [tenancyId, setTenancyId] = useState("");
  const [complaintDate, setComplaintDate] = useState(todayIST());
  const [source, setSource] = useState("ROOMMATE");
  const [category, setCategory] = useState("NOISE");
  const [severity, setSeverity] = useState("MEDIUM");
  const [description, setDescription] = useState("");
  const [descError, setDescError] = useState<string | null>(null);
  const [evidenceItems, setEvidenceItems] = useState<ManagedDocumentItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Action Prompt Modal replacing window.prompt
  const [actionPrompt, setActionPrompt] = useState<{
    id: string;
    status: string;
  } | null>(null);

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
    } catch (err) {
      notify.error("Failed to load complaints", fromCaughtError(err).message);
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
    if (description.trim().length < 5) {
      setDescError("Enter at least 5 characters describing the incident.");
      document.getElementById("cmp-desc")?.focus();
      return;
    }
    setDescError(null);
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
          description: description.trim(),
        }),
      });
      const parsed = await readApiResponse<{ complaint: { id: string } }>(res);
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }

      // Upload optional complaint evidence privately via POST /api/documents
      const validFiles = evidenceItems.filter((f) => f.file && f.status !== "INVALID");
      for (const item of validFiles) {
        await xhrUploadTenantDocument({
          file: item.file!,
          tenantId: "",
          tenancyId,
          category: "COMPLAINT_EVIDENCE",
          notes: `Complaint ${parsed.data.complaint.id}`,
        });
      }

      notify.success("Complaint recorded", "Logged in incident history and tenant record.");
      setOpen(false);
      setDescription("");
      setEvidenceItems([]);
      await loadAll();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmStatusAction(actionTaken: string) {
    if (!actionPrompt) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/complaints", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: actionPrompt.id,
          status: actionPrompt.status,
          actionTaken,
        }),
      });
      const parsed = await readApiResponse(res);
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success("Complaint updated", `Status changed to ${actionPrompt.status.replace(/_/g, " ")}.`);
      setActionPrompt(null);
      await loadAll();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Conduct & Incident Log"
        title="Complaints & Incidents"
        subtitle="Track roommate or society complaints, formal warnings, and owner-reviewed termination requests without automated penalties."
        actions={
          <button
            type="button"
            onClick={() => setOpen(true)}
            disabled={tenancies.length === 0}
            className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold disabled:opacity-40"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Record Complaint
          </button>
        }
      />

      {loading ? (
        <SkeletonBlock className="h-60" />
      ) : complaints.length === 0 ? (
        <EmptyState
          icon={<AlertTriangle className="h-6 w-6" aria-hidden="true" />}
          title="No complaints recorded"
          description="Any noise, cleanliness, or society-rule incidents can be logged here with evidence, formal warnings, and owner review history."
        />
      ) : (
        <div className="space-y-3">
          {complaints.map((c) => (
            <GlassCard key={String(c.id)} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold">
                      {String(c.tenantName)} ({String(c.bedCode)}) ·{" "}
                      {String(c.category).replace(/_/g, " ")}
                    </h2>
                    <StatusBadge
                      label={String(c.severity)}
                      variant={statusToVariant(String(c.severity))}
                    />
                    <StatusBadge
                      label={String(c.status).replace(/_/g, " ")}
                      variant={statusToVariant(String(c.status))}
                    />
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {formatIndianDate(String(c.complaintDate))} · Source: {String(c.source)}
                  </p>
                  <p className="mt-2 text-sm text-[var(--text-primary)]">
                    {String(c.description)}
                  </p>
                  {Boolean(c.actionTaken) && (
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      Action: {String(c.actionTaken)}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setActionPrompt({ id: String(c.id), status: "WARNING_ISSUED" })
                    }
                    className="glass-button-secondary px-3 py-1.5 text-xs font-medium"
                  >
                    Issue Warning
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActionPrompt({
                        id: String(c.id),
                        status: "TERMINATION_REQUESTED",
                      })
                    }
                    className="rounded-xl border border-[#B81D1D]/30 px-3 py-1.5 text-xs font-medium text-[var(--danger-ink)] hover:bg-[#B81D1D]/10"
                  >
                    Request Termination Review
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActionPrompt({ id: String(c.id), status: "RESOLVED" })
                    }
                    className="rounded-xl bg-[#08704F] px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Resolve
                  </button>
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      <ModalDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Record Complaint / Incident"
        maxWidthClass="w-full max-w-xl"
      >
        <form noValidate onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="cmp-tenancy" className="mb-1 block text-xs font-medium">
              Tenant *
            </label>
            <select
              id="cmp-tenancy"
              value={tenancyId}
              onChange={(e) => setTenancyId(e.target.value)}
              className="glass-input h-10 w-full px-3 text-sm"
            >
              {tenancies.map((t) => (
                <option key={t.tenancyId} value={t.tenancyId}>
                  {t.tenantName} ({t.bedCode})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Date</label>
              <input
                type="date"
                value={complaintDate}
                onChange={(e) => setComplaintDate(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Source</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              >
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
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              >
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
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="glass-input h-10 w-full px-3 text-sm"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="cmp-desc" className="mb-1 block text-xs font-medium">
              Description *
            </label>
            <textarea
              id="cmp-desc"
              rows={3}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (descError) setDescError(null);
              }}
              className={`glass-input w-full p-3 text-sm ${
                descError ? "!border-[#B81D1D]" : ""
              }`}
            />
            <InlineFieldError message={descError} />
          </div>

          <DocumentUploadZone
            title="Complaint Evidence"
            description="Attach optional supporting photo or PDF (stored privately)."
            multiple
            items={evidenceItems}
            onFilesValidated={(newItems) =>
              setEvidenceItems((prev) => [...prev, ...newItems])
            }
            onReplaceItem={(oldId, rep) =>
              setEvidenceItems((prev) => prev.map((p) => (p.localId === oldId ? rep : p)))
            }
            onRemoveItem={(id) =>
              setEvidenceItems((prev) => prev.filter((p) => p.localId !== id))
            }
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="glass-button-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="glass-button-primary px-4 py-2 text-sm font-semibold"
            >
              {submitting ? "Submitting..." : "Submit Complaint"}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ReasonPromptDialog
        open={Boolean(actionPrompt)}
        onClose={() => setActionPrompt(null)}
        onSubmit={confirmStatusAction}
        title={`Update Complaint: ${actionPrompt?.status.replace(/_/g, " ") ?? ""}`}
        subtitle="Record the action taken or resolution note for the audit log"
        fieldLabel="Action Taken / Resolution Note"
        placeholder="e.g. Spoken to tenant and formal written warning issued"
        confirmLabel="Update Status"
        destructive={actionPrompt?.status === "TERMINATION_REQUESTED"}
        loading={submitting}
      />
    </div>
  );
}
