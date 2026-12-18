"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  FolderLock,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  EmptyState,
  MetricCard,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import {
  ConfirmDialog,
  ModalDialog,
  ReasonPromptDialog,
} from "@/components/ui/modal-dialog";
import { ErrorState, notify } from "@/components/ui/feedback";
import {
  DocumentUploadZone,
  type ManagedDocumentItem,
  xhrUploadTenantDocument,
} from "@/components/documents/document-uploader";
import {
  DocumentViewerModal,
  type DocumentViewerTarget,
} from "@/components/documents/document-viewer-modal";
import { formatFileSize } from "@/lib/documents/client-validation";
import { fromCaughtError, readApiResponse } from "@/lib/errors/client-errors";

const DOC_CATEGORIES = [
  { value: "PHOTOGRAPH", label: "Tenant Photograph" },
  { value: "MASKED_AADHAAR", label: "Masked Aadhaar" },
  { value: "ALT_IDENTITY_PROOF", label: "Alternative ID Proof" },
  { value: "BIODATA", label: "Biodata" },
  { value: "COMPANY_ID", label: "Company ID" },
  { value: "EMPLOYMENT_VERIFICATION", label: "Employment Verification" },
  { value: "RENTAL_AGREEMENT", label: "Rental Agreement" },
  { value: "POLICE_VERIFICATION", label: "Police Verification" },
  { value: "PAYMENT_PROOF", label: "Payment Proof" },
  { value: "COMPLAINT_EVIDENCE", label: "Complaint Evidence" },
  { value: "OTHER", label: "Other Document" },
];

export default function DocumentsPage() {
  const [docs, setDocs] = useState<Array<Record<string, unknown>>>([]);
  const [tenancies, setTenancies] = useState<
    Array<{ tenancyId: string; tenantId?: string; fullLegalName?: string; tenantName?: string; bedCode: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [viewerTarget, setViewerTarget] = useState<DocumentViewerTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Upload Dialog State
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTenancyId, setUploadTenancyId] = useState("");
  const [uploadCategory, setUploadCategory] = useState("MASKED_AADHAAR");
  const [uploadMaskedRef, setUploadMaskedRef] = useState("");
  const [uploadItems, setUploadItems] = useState<ManagedDocumentItem[]>([]);
  const [uploading, setUploading] = useState(false);

  async function loadDocs() {
    try {
      setLoadError(null);
      const [dRes, tRes] = await Promise.all([
        fetch("/api/documents"),
        fetch("/api/tenants?tab=ALL"),
      ]);
      const dParsed = await readApiResponse<{ documents: Array<Record<string, unknown>> }>(dRes);
      if (!dParsed.ok) {
        setLoadError(dParsed.error.message);
        return;
      }
      setDocs(dParsed.data.documents || []);

      if (tRes.ok) {
        const tJson = await tRes.json();
        const list = tJson.tenants || [];
        setTenancies(list);
        if (!uploadTenancyId && list[0]) {
          setUploadTenancyId(list[0].tenancyId);
        }
      }
    } catch (err) {
      setLoadError(fromCaughtError(err).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadDocs();
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openViewer(doc: Record<string, unknown>) {
    try {
      const res = await fetch(`/api/documents/${String(doc.id)}/signed-url`);
      const parsed = await readApiResponse<{
        signedUrl: string;
        mimeType: string;
        fileName: string;
      }>(res, "Access restricted or signed URL could not be generated.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      setViewerTarget({
        fileName: parsed.data.fileName,
        mimeType: parsed.data.mimeType,
        fileSizeBytes: Number(doc.fileSizeBytes || 0),
        categoryLabel: String(doc.category || "").replace(/_/g, " "),
        status: String(doc.verificationStatus || ""),
        previewUrl: parsed.data.signedUrl,
        downloadUrl: parsed.data.signedUrl,
      });
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    }
  }

  async function verifyDoc(id: string) {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/documents/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "VERIFIED" }),
      });
      const parsed = await readApiResponse(res);
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success("Document verified", "Verification status saved to resident dossier.");
      await loadDocs();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function rejectDoc(reason: string) {
    if (!rejectTarget) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/documents/${rejectTarget}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "REJECTED", rejectionReason: reason }),
      });
      const parsed = await readApiResponse(res);
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.warning("Document rejected", "Marked rejected with reason for re-upload.");
      setRejectTarget(null);
      await loadDocs();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function confirmDeleteDoc() {
    if (!deleteTarget) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/documents/${deleteTarget}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Retention / owner deletion" }),
      });
      const parsed = await readApiResponse(res);
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success("Document deleted", "Private file removed; audit record preserved.");
      setDeleteTarget(null);
      await loadDocs();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleUploadSubmit(e: React.FormEvent) {
    e.preventDefault();
    const selectedTenancy = tenancies.find((t) => t.tenancyId === uploadTenancyId);
    const readyItems = uploadItems.filter((i) => i.file && i.status !== "INVALID");
    if (!selectedTenancy || readyItems.length === 0) {
      notify.error("Select a resident and a valid document first.");
      return;
    }

    setUploading(true);
    let anyFailed = false;
    for (const item of readyItems) {
      setUploadItems((prev) =>
        prev.map((p) =>
          p.localId === item.localId ? { ...p, status: "UPLOADING", progress: 5 } : p
        )
      );
      const res = await xhrUploadTenantDocument({
        file: item.file!,
        tenantId: selectedTenancy.tenantId || "",
        tenancyId: selectedTenancy.tenancyId,
        category: uploadCategory,
        maskedReference: uploadMaskedRef || undefined,
        onProgress: (pct) => {
          setUploadItems((prev) =>
            prev.map((p) => (p.localId === item.localId ? { ...p, progress: pct } : p))
          );
        },
      });
      if (res.ok) {
        setUploadItems((prev) =>
          prev.map((p) =>
            p.localId === item.localId ? { ...p, status: "UPLOADED", progress: 100 } : p
          )
        );
      } else {
        anyFailed = true;
        setUploadItems((prev) =>
          prev.map((p) =>
            p.localId === item.localId
              ? { ...p, status: "FAILED", error: res.error }
              : p
          )
        );
      }
    }
    setUploading(false);

    if (!anyFailed) {
      notify.success("Documents uploaded privately");
      setUploadOpen(false);
      setUploadItems([]);
      setUploadMaskedRef("");
      await loadDocs();
    } else {
      notify.error("Some uploads failed", "Review errors below and retry.");
    }
  }

  const verifiedCount = docs.filter((d) => d.verificationStatus === "VERIFIED").length;
  const pendingCount = docs.filter(
    (d) => d.verificationStatus === "UPLOADED" || d.verificationStatus === "PENDING_VERIFICATION"
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Private Document Vault"
        title="Documents & Verification"
        subtitle="Role-gated identity & verification vault with magic-byte checks and 60-second signed preview URLs."
        actions={
          <button
            type="button"
            disabled={tenancies.length === 0}
            onClick={() => setUploadOpen(true)}
            className="glass-button-primary inline-flex h-10 items-center gap-1.5 px-4 text-xs font-semibold disabled:opacity-45"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Upload Document
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <MetricCard label="Total Stored Documents" value={docs.length} tone="brand" />
        <MetricCard label="Verified Files" value={verifiedCount} tone="success" />
        <MetricCard
          label="Pending Verification"
          value={pendingCount}
          tone={pendingCount > 0 ? "warning" : "neutral"}
        />
      </div>

      {loading ? (
        <SkeletonBlock className="h-64" />
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={() => { setLoading(true); void loadDocs(); }} />
      ) : docs.length === 0 ? (
        <EmptyState
          icon={<FolderLock className="h-6 w-6" aria-hidden="true" />}
          title="No documents uploaded"
          description="Upload masked Aadhaar, company IDs, photographs, or agreements from tenant onboarding, profiles, or right here."
          action={
            tenancies.length > 0 ? (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="glass-button-primary px-4 py-2 text-xs font-semibold"
              >
                Upload First Document
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="glass-table-wrap overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] text-xs text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Tenant</th>
                  <th scope="col" className="px-4 py-3 font-medium">Category &amp; File</th>
                  <th scope="col" className="px-4 py-3 font-medium">Verification</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--glass-border)]">
                {docs.map((d) => (
                  <tr key={String(d.id)} className="hover:bg-[var(--bg-elevated)]/40">
                    <td className="px-4 py-3 text-xs">
                      <p className="text-sm font-semibold">{String(d.tenantName)}</p>
                      <p className="text-[var(--text-secondary)]">{String(d.tenantCode)}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold">{String(d.category).replace(/_/g, " ")}</p>
                      <p className="text-[var(--text-secondary)]">
                        {String(d.originalFileName)} · {formatFileSize(Number(d.fileSizeBytes || 0))}
                        {d.maskedReference ? ` · Ref ${String(d.maskedReference)}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        label={String(d.verificationStatus).replace(/_/g, " ")}
                        variant={statusToVariant(String(d.verificationStatus))}
                      />
                    </td>
                    <td className="px-4 py-3 text-right space-x-3 whitespace-nowrap">
                      {d.canAccess ? (
                        <button
                          type="button"
                          onClick={() => void openViewer(d)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-ink)] hover:underline"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Preview
                        </button>
                      ) : (
                        <span className="text-xs text-[var(--text-secondary)]">Owner only</span>
                      )}
                      {d.verificationStatus !== "VERIFIED" && (
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => void verifyDoc(String(d.id))}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--success-ink)] hover:underline"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Verify
                        </button>
                      )}
                      {d.verificationStatus !== "REJECTED" && (
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => setRejectTarget(String(d.id))}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--warning)] hover:underline"
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Reject
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => setDeleteTarget(String(d.id))}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--danger-ink)] hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Upload Modal */}
      <ModalDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload Verification Document"
        subtitle="Encrypted private storage · Server-side magic-byte check"
        maxWidthClass="w-full max-w-xl"
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="doc-tenancy" className="mb-1 block text-xs font-medium">
                Tenant *
              </label>
              <select
                id="doc-tenancy"
                value={uploadTenancyId}
                onChange={(e) => setUploadTenancyId(e.target.value)}
                className="glass-input h-10 w-full px-3 text-xs"
              >
                {tenancies.map((t) => (
                  <option key={t.tenancyId} value={t.tenancyId}>
                    {t.fullLegalName || t.tenantName || "Resident"} ({t.bedCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="doc-cat" className="mb-1 block text-xs font-medium">
                Document Category *
              </label>
              <select
                id="doc-cat"
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value)}
                className="glass-input h-10 w-full px-3 text-xs"
              >
                {DOC_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="doc-ref" className="mb-1 block text-xs font-medium">
                Masked Reference Last 4 Digits (optional)
              </label>
              <input
                id="doc-ref"
                maxLength={4}
                inputMode="numeric"
                value={uploadMaskedRef}
                onChange={(e) => setUploadMaskedRef(e.target.value.replace(/\D/g, ""))}
                placeholder="e.g. 1234"
                className="glass-input h-10 w-full px-3 text-xs tabular-nums"
              />
            </div>
          </div>

          <DocumentUploadZone
            title="Select File"
            description="Drag & drop, browse device, or capture with camera."
            multiple
            items={uploadItems}
            onFilesValidated={(newItems) =>
              setUploadItems((prev) => [
                ...prev,
                ...newItems.map((ni) => ({ ...ni, category: uploadCategory })),
              ])
            }
            onReplaceItem={(oldId, rep) =>
              setUploadItems((prev) =>
                prev.map((p) => (p.localId === oldId ? { ...rep, category: uploadCategory } : p))
              )
            }
            onRemoveItem={(id) =>
              setUploadItems((prev) => prev.filter((p) => p.localId !== id))
            }
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setUploadOpen(false)}
              className="glass-button-secondary px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading || uploadItems.filter((i) => i.status !== "INVALID").length === 0}
              className="glass-button-primary px-4 py-2 text-xs font-semibold disabled:opacity-45"
            >
              {uploading ? "Uploading document..." : "Upload Privately"}
            </button>
          </div>
        </form>
      </ModalDialog>

      <DocumentViewerModal
        target={viewerTarget}
        onClose={() => setViewerTarget(null)}
      />

      <ReasonPromptDialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        onSubmit={rejectDoc}
        title="Reject Document"
        subtitle="Specify why this document requires re-upload"
        fieldLabel="Rejection Reason"
        placeholder="e.g. Masked digits unclear or image cropped"
        confirmLabel="Mark Rejected"
        loading={actionLoading}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteDoc}
        title="Delete Private Document?"
        message="This permanently removes the stored document file while keeping non-sensitive audit metadata."
        consequences={[
          "The binary file is deleted from private storage.",
          "Residents or staff will no longer be able to download it.",
        ]}
        confirmLabel="Delete Permanently"
        destructive
        loading={actionLoading}
      />
    </div>
  );
}
