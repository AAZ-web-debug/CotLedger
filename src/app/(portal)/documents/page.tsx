"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, FolderLock, Trash2, XCircle } from "lucide-react";
import {
  Card,
  EmptyState,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import { toast } from "sonner";

export default function DocumentsPage() {
  const [docs, setDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  async function loadDocs() {
    try {
      const res = await fetch("/api/documents");
      const json = await res.json();
      setDocs(json.documents || []);
    } catch {
      toast.error("Failed to load documents");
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
  }, []);

  async function openSigned(id: string) {
    try {
      const res = await fetch(`/api/documents/${id}/signed-url`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      window.open(json.signedUrl, "_blank", "noopener");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Access forbidden");
    }
  }

  async function updateStatus(id: string, status: "VERIFIED" | "REJECTED") {
    try {
      const res = await fetch(`/api/documents/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success(`Document marked ${status.toLowerCase()}`);
      loadDocs();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    }
  }

  async function deleteDoc(id: string) {
    if (!window.confirm("Delete this document file permanently? Non-sensitive audit metadata is preserved.")) return;
    try {
      const res = await fetch(`/api/documents/${id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Retention / manual deletion" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success("Document deleted");
      loadDocs();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete forbidden");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Documents & Verification"
        subtitle="Private role-gated document vault with magic-byte validation and 60-second signed access URLs"
      />

      {loading ? (
        <SkeletonBlock className="h-64" />
      ) : docs.length === 0 ? (
        <EmptyState
          icon={<FolderLock className="h-6 w-6" />}
          title="No documents uploaded"
          description="Upload verification documents from any tenant profile or during onboarding."
        />
      ) : (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-xs text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Tenant</th>
                  <th scope="col" className="px-4 py-3 font-medium">Category &amp; File</th>
                  <th scope="col" className="px-4 py-3 font-medium">Verification</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold text-sm">{d.tenantName}</p>
                      <p className="text-[var(--text-secondary)]">{d.tenantCode}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium">{d.category.replace(/_/g, " ")}</p>
                      <p className="text-[var(--text-secondary)]">
                        {d.originalFileName} • {Math.round(d.fileSizeBytes / 1024)} KB
                        {d.maskedReference ? ` • ${d.maskedReference}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge label={d.verificationStatus.replace(/_/g, " ")} variant={statusToVariant(d.verificationStatus)} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {d.canAccess ? (
                        <button type="button" onClick={() => openSigned(d.id)} className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline">
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> View
                        </button>
                      ) : (
                        <span className="text-xs text-[var(--text-secondary)]">Owner only</span>
                      )}
                      {d.verificationStatus !== "VERIFIED" && (
                        <button type="button" onClick={() => updateStatus(d.id, "VERIFIED")} className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 hover:underline">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Verify
                        </button>
                      )}
                      {d.verificationStatus !== "REJECTED" && (
                        <button type="button" onClick={() => updateStatus(d.id, "REJECTED")} className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 hover:underline">
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Reject
                        </button>
                      )}
                      <button type="button" onClick={() => deleteDoc(d.id)} className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline">
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
