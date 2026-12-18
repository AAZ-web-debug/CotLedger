"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  Lock,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import {
  EmptyState,
  GlassCard,
  GlassTabs,
  MetricCard,
  MoneyText,
  PageHeader,
  SectionHeader,
  SkeletonBlock,
  StatusBadge,
  statusToVariant,
  TimelineList,
} from "@/components/ui/primitives";
import {
  ConfirmDialog,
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
import { EditTenantDialog } from "@/components/tenants/edit-tenant-dialog";
import { TenantActionsMenu } from "@/components/tenants/tenant-actions-menu";
import { formatFileSize } from "@/lib/documents/client-validation";
import { formatIndianDate } from "@/lib/dates/calendar";
import { fromCaughtError, readApiResponse } from "@/lib/errors/client-errors";

type ProfileTab =
  | "overview"
  | "personal"
  | "contacts"
  | "documents"
  | "rental"
  | "payments"
  | "electricity"
  | "deposit"
  | "notice"
  | "complaints"
  | "activity";

const VALID_TABS = new Set<ProfileTab>([
  "overview",
  "personal",
  "contacts",
  "documents",
  "rental",
  "payments",
  "electricity",
  "deposit",
  "notice",
  "complaints",
  "activity",
]);

export default function TenantProfilePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab") as ProfileTab | null;

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<ProfileTab>(
    requestedTab && VALID_TABS.has(requestedTab) ? requestedTab : "overview"
  );

  useEffect(() => {
    if (requestedTab && VALID_TABS.has(requestedTab)) {
      Promise.resolve().then(() => setTab(requestedTab));
    }
  }, [requestedTab]);

  // Document upload + preview + verify
  const [docCategory, setDocCategory] = useState("MASKED_AADHAAR");
  const [docMaskedRef, setDocMaskedRef] = useState("");
  const [uploadItems, setUploadItems] = useState<ManagedDocumentItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [viewerTarget, setViewerTarget] = useState<DocumentViewerTarget | null>(
    null
  );
  const [rejectDocId, setRejectDocId] = useState<string | null>(null);
  const [deleteDocId, setDeleteDocId] = useState<string | null>(null);
  const [docActionLoading, setDocActionLoading] = useState(false);

  // Full Edit modal
  const [editOpen, setEditOpen] = useState(false);

  async function loadProfile() {
    setLoadError(null);
    try {
      const res = await fetch(`/api/tenants/${id}`, { cache: "no-store" });
      const parsed = await readApiResponse(
        res,
        "Unable to load tenant profile."
      );
      if (!parsed.ok) {
        setLoadError(parsed.error.message);
        return;
      }
      setData(parsed.data);
    } catch (err) {
      setLoadError(fromCaughtError(err).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadProfile();
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function handleUploadDocs(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    const ready = uploadItems.filter((i) => i.file && i.status !== "INVALID");
    if (ready.length === 0) {
      notify.warning("Select a valid PDF, JPG, PNG, or WebP document first.");
      return;
    }

    setUploading(true);
    let anyFailed = false;
    for (const item of ready) {
      if (!item.file) continue;
      setUploadItems((prev) =>
        prev.map((p) =>
          p.localId === item.localId
            ? { ...p, status: "UPLOADING", progress: 8 }
            : p
        )
      );
      const res = await xhrUploadTenantDocument({
        file: item.file,
        tenantId: data.tenant.id,
        tenancyId: data.tenancy.id,
        category: docCategory,
        maskedReference: docMaskedRef || undefined,
        onProgress: (pct) => {
          setUploadItems((prev) =>
            prev.map((p) =>
              p.localId === item.localId ? { ...p, progress: pct } : p
            )
          );
        },
      });
      if (res.ok) {
        setUploadItems((prev) =>
          prev.map((p) =>
            p.localId === item.localId
              ? { ...p, status: "UPLOADED", progress: 100 }
              : p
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

    if (anyFailed) {
      notify.error(
        "Some uploads did not finish",
        "Check highlighted file error details and retry."
      );
    } else {
      notify.success(
        "Document uploaded privately",
        "Stored in private vault; manual verification pending."
      );
      setUploadItems([]);
      setDocMaskedRef("");
      await loadProfile();
    }
  }

  async function handleRetrySingleDoc(localId: string) {
    if (!data) return;
    const target = uploadItems.find((i) => i.localId === localId);
    if (!target?.file) return;
    setUploadItems((prev) =>
      prev.map((p) =>
        p.localId === localId
          ? { ...p, status: "UPLOADING", progress: 10, error: undefined }
          : p
      )
    );
    const res = await xhrUploadTenantDocument({
      file: target.file,
      tenantId: data.tenant.id,
      tenancyId: data.tenancy.id,
      category: docCategory,
      maskedReference: docMaskedRef || undefined,
      onProgress: (pct) => {
        setUploadItems((prev) =>
          prev.map((p) => (p.localId === localId ? { ...p, progress: pct } : p))
        );
      },
    });
    if (res.ok) {
      notify.success("Document uploaded");
      setUploadItems((prev) => prev.filter((p) => p.localId !== localId));
      await loadProfile();
    } else {
      setUploadItems((prev) =>
        prev.map((p) =>
          p.localId === localId
            ? { ...p, status: "FAILED", error: res.error }
            : p
        )
      );
      notify.error("Retry failed", res.error);
    }
  }

  async function handleOpenSignedDoc(doc: {
    id: string;
    originalFileName: string;
    mimeType: string;
    fileSizeBytes: number;
    category: string;
    verificationStatus: string;
  }) {
    try {
      const res = await fetch(`/api/documents/${doc.id}/signed-url`, {
        cache: "no-store",
      });
      const parsed = await readApiResponse<{ signedUrl: string }>(
        res,
        "Unable to generate secure preview link."
      );
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      setViewerTarget({
        fileName: doc.originalFileName,
        mimeType: doc.mimeType,
        fileSizeBytes: doc.fileSizeBytes,
        categoryLabel: doc.category.replace(/_/g, " "),
        status: doc.verificationStatus,
        previewUrl: parsed.data.signedUrl,
        downloadUrl: parsed.data.signedUrl,
      });
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    }
  }

  async function handleVerifyDoc(
    docId: string,
    status: "VERIFIED" | "REJECTED",
    reason?: string
  ) {
    setDocActionLoading(true);
    try {
      const res = await fetch(`/api/documents/${docId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          rejectionReason: reason,
        }),
      });
      const parsed = await readApiResponse(
        res,
        "Unable to update verification status."
      );
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success(
        `Document ${status === "VERIFIED" ? "verified" : "rejected"}`
      );
      setRejectDocId(null);
      await loadProfile();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setDocActionLoading(false);
    }
  }

  async function handleDeleteDoc() {
    if (!deleteDocId) return;
    setDocActionLoading(true);
    try {
      const res = await fetch(`/api/documents/${deleteDocId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Removed from tenant profile vault" }),
      });
      const parsed = await readApiResponse(res, "Unable to delete document.");
      if (!parsed.ok) {
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success("Document removed", "Private file removed and logged.");
      setDeleteDocId(null);
      await loadProfile();
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setDocActionLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-14 w-80" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <ErrorState
        title="Could not load tenant profile"
        message={loadError || "Resident record could not be retrieved."}
        onRetry={() => {
          setLoading(true);
          void loadProfile();
        }}
      />
    );
  }

  const fo = data.financialOverview;
  const electricityCharges = (data.charges || []).filter((c: any) => c.chargeType === "ELECTRICITY");

  const tabs: Array<{ id: ProfileTab; label: string; count?: number }> = [
    { id: "overview", label: "Overview" },
    { id: "personal", label: "Personal & Employment" },
    { id: "contacts", label: "Contacts" },
    { id: "documents", label: "Documents", count: data.documents.length },
    { id: "rental", label: "Tenancy History" },
    { id: "payments", label: "Payments", count: data.payments.length },
    { id: "electricity", label: "Electricity", count: electricityCharges.length },
    { id: "deposit", label: "Security Deposit" },
    { id: "notice", label: "Notices & Checkout" },
    { id: "complaints", label: "Complaints", count: data.complaints.length },
    { id: "activity", label: "Activity History" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${data.tenant.tenantCode} · ${data.tenancy.currentBed?.code ?? "Vacated"}`}
        title={data.tenant.fullLegalName}
        subtitle={`Joined ${formatIndianDate(data.tenancy.joiningDate)} · Rent anchor day ${data.tenancy.rentCycleAnchorDay}`}
        actions={
          <>
            <StatusBadge
              label={data.tenancy.status.replace(/_/g, " ")}
              variant={statusToVariant(data.tenancy.status)}
            />
            {data.tenant.isArchived && (
              <StatusBadge label="Archived" variant="neutral" />
            )}
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="glass-button-secondary inline-flex h-10 items-center gap-1.5 px-3.5 text-xs font-medium"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Edit Tenant
            </button>
            <Link
              href={`/rent-payments?action=record&tenancyId=${data.tenancy.id}`}
              className="glass-button-primary inline-flex h-10 items-center px-4 text-xs font-semibold"
            >
              Record Payment
            </Link>
            <TenantActionsMenu
              tenant={{
                tenancyId: data.tenancy.id,
                tenantId: data.tenant.id,
                tenantCode: data.tenant.tenantCode,
                fullLegalName: data.tenant.fullLegalName,
                mobileNumber: data.tenant.mobileNumber,
                status: data.tenancy.status,
                isArchived: data.tenant.isArchived,
                bedCode: data.tenancy.currentBed?.code ?? null,
                canDelete: data.deletionEligibility?.eligible,
              }}
              showViewProfile={false}
              onChanged={() => void loadProfile()}
              onDeleted={() => router.push("/tenants")}
            />
          </>
        }
      />

      <GlassTabs
        ariaLabel="Tenant profile sections"
        value={tab}
        onChange={setTab}
        tabs={tabs}
      />

      {tab === "overview" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Gross Outstanding"
              value={<MoneyText paise={fo.grossOutstandingPaise} />}
              tone={fo.grossOutstandingPaise > 0 ? "warning" : "neutral"}
              subtext={
                <span>
                  Rent <MoneyText paise={fo.totalRentOutstandingPaise} /> · Elec{" "}
                  <MoneyText paise={fo.electricityOutstandingPaise} />
                </span>
              }
            />
            <MetricCard
              label="Available Security Deposit"
              value={<MoneyText paise={fo.availableDepositPaise} />}
              tone="brand"
              subtext={
                <span>
                  Required <MoneyText paise={fo.requiredDepositPaise} /> · Pending{" "}
                  <MoneyText paise={fo.pendingDepositPaise} />
                </span>
              }
            />
            <MetricCard
              label="Net Recoverable Beyond Deposit"
              value={<MoneyText paise={fo.netRecoverableBeyondDepositPaise} />}
              tone={fo.netRecoverableBeyondDepositPaise > 0 ? "danger" : "neutral"}
              subtext={
                <span>
                  Unapplied credits: <MoneyText paise={fo.unappliedCreditsPaise} />
                </span>
              }
            />
            <MetricCard
              label="6-Month Lock-in Completion"
              value={formatIndianDate(data.tenancy.minimumStayCompletionDate)}
              tone="success"
              subtext={
                <span>
                  Monthly rent <MoneyText paise={data.tenancy.monthlyRentPaise} />
                </span>
              }
            />
          </div>

          <GlassCard>
            <SectionHeader
              title="Charges & Billing Schedule"
              subtitle="Rent, electricity shares, and checkout charges for this tenancy"
            />
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--glass-border)] text-xs text-[var(--text-secondary)]">
                  <tr>
                    <th scope="col" className="pb-2.5 font-medium">
                      Charge
                    </th>
                    <th scope="col" className="pb-2.5 font-medium">
                      Due Date
                    </th>
                    <th scope="col" className="pb-2.5 text-right font-medium">
                      Amount
                    </th>
                    <th scope="col" className="pb-2.5 text-right font-medium">
                      Paid
                    </th>
                    <th scope="col" className="pb-2.5 text-right font-medium">
                      Outstanding
                    </th>
                    <th scope="col" className="pb-2.5 font-medium">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]">
                  {data.charges.map((c: any) => (
                    <tr key={c.id} className="hover:bg-[var(--bg-elevated)]/40">
                      <td className="py-2.5 text-xs font-medium">
                        {c.description}
                      </td>
                      <td className="py-2.5 text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatIndianDate(c.dueDate)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        <MoneyText paise={c.adjustedAmountPaise} />
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        <MoneyText paise={c.paidPaise} />
                      </td>
                      <td className="py-2.5 text-right font-semibold tabular-nums">
                        <MoneyText paise={c.outstandingPaise} />
                      </td>
                      <td className="py-2.5">
                        <StatusBadge
                          label={c.status.replace(/_/g, " ")}
                          variant={statusToVariant(c.status)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassCard>
        </div>
      )}

      {tab === "personal" && (
        <GlassCard>
          <SectionHeader
            title="Personal & Employment Details"
            subtitle="Edit contact, address, and employer information safely without altering rent or lock-in rules"
            actions={
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="glass-button-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium"
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit Details
              </button>
            }
          />
          <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-xs text-[var(--text-secondary)]">Full Legal Name</dt>
              <dd className="mt-0.5 font-medium">{data.tenant.fullLegalName}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-secondary)]">Mobile Number</dt>
              <dd className="mt-0.5 font-medium">{data.tenant.mobileNumber}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-secondary)]">Alternate Mobile</dt>
              <dd className="mt-0.5 font-medium">{data.tenant.altMobileNumber || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-secondary)]">Email</dt>
              <dd className="mt-0.5 font-medium">{data.tenant.email || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-secondary)]">Occupation</dt>
              <dd className="mt-0.5 font-medium">{data.tenant.occupation || "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-secondary)]">Hometown / City</dt>
              <dd className="mt-0.5 font-medium">
                {[data.tenant.hometown, data.tenant.city, data.tenant.state]
                  .filter(Boolean)
                  .join(", ") || "—"}
              </dd>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <dt className="text-xs text-[var(--text-secondary)]">Permanent Address</dt>
              <dd className="mt-0.5 font-medium">
                {data.tenant.permanentAddress}
                {data.tenant.pinCode ? ` — ${data.tenant.pinCode}` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-secondary)]">Employer / Company</dt>
              <dd className="mt-0.5 font-medium">
                {data.tenant.employment?.companyName || "—"}
                {data.tenant.employment?.employeeId
                  ? ` (${data.tenant.employment.employeeId})`
                  : ""}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-secondary)]">Designation</dt>
              <dd className="mt-0.5 font-medium">
                {data.tenant.employment?.designation || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-secondary)]">Office Address</dt>
              <dd className="mt-0.5 font-medium">
                {data.tenant.employment?.officeAddress || "—"}
              </dd>
            </div>
            {data.tenant.personalNotes && (
              <div className="sm:col-span-2 lg:col-span-3">
                <dt className="text-xs text-[var(--text-secondary)]">Notes</dt>
                <dd className="mt-0.5 whitespace-pre-wrap text-xs text-[var(--text-primary)]">
                  {data.tenant.personalNotes}
                </dd>
              </div>
            )}
          </dl>
        </GlassCard>
      )}

      {tab === "contacts" && (
        <GlassCard>
          <SectionHeader
            title="Parent, Local Reference & Emergency Contacts"
            actions={
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="glass-button-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit Contacts
              </button>
            }
          />
          <div className="mt-4">
            {data.tenant.contacts.length === 0 ? (
              <EmptyState
                icon={<FileText className="h-6 w-6" aria-hidden="true" />}
                title="No contacts recorded"
                description="Add parent, guardian, or local reference contacts for emergency verification."
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {data.tenant.contacts.map((c: any) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm">{c.fullName}</span>
                      {c.isEmergencyContact && (
                        <StatusBadge label="Emergency Contact" variant="danger" />
                      )}
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      {c.contactType.replace(/_/g, " ")} · {c.relationship}
                    </p>
                    <p className="mt-1 font-medium">{c.primaryPhone}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </GlassCard>
      )}

      {tab === "documents" && (
        <div className="space-y-4">
          <GlassCard>
            <SectionHeader
              title="Upload Private Verification Document"
              subtitle="Files are validated by magic bytes, stored privately, and viewed only via short-lived 60-second signed links"
            />
            <form noValidate onSubmit={handleUploadDocs} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Document Category
                  </label>
                  <select
                    value={docCategory}
                    onChange={(e) => setDocCategory(e.target.value)}
                    className="glass-input h-10 w-full px-3 text-xs"
                  >
                    <option value="PHOTOGRAPH">Tenant Photograph</option>
                    <option value="MASKED_AADHAAR">Masked Aadhaar</option>
                    <option value="ALT_IDENTITY_PROOF">Alternative ID Proof</option>
                    <option value="BIODATA">Biodata</option>
                    <option value="COMPANY_ID">Company ID</option>
                    <option value="EMPLOYMENT_VERIFICATION">
                      Employment Verification
                    </option>
                    <option value="RENTAL_AGREEMENT">Rental Agreement</option>
                    <option value="POLICE_VERIFICATION">Police Verification</option>
                    <option value="PAYMENT_PROOF">Payment Proof</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Last 4 Digits Ref (Optional — Masked Aadhaar recommended)
                  </label>
                  <input
                    maxLength={4}
                    value={docMaskedRef}
                    onChange={(e) =>
                      setDocMaskedRef(e.target.value.replace(/\D/g, ""))
                    }
                    placeholder="1234"
                    className="glass-input h-10 w-full px-3 text-xs"
                  />
                </div>
              </div>

              <DocumentUploadZone
                title={`Attach ${docCategory.replace(/_/g, " ").toLowerCase()}`}
                description="Drag and drop, browse PDF/image, or capture via mobile camera"
                imagesOnly={docCategory === "PHOTOGRAPH"}
                multiple={docCategory !== "PHOTOGRAPH"}
                cameraFacing={docCategory === "PHOTOGRAPH" ? "user" : "environment"}
                items={uploadItems}
                onFilesValidated={(newItems) => {
                  const enriched = newItems.map((it) => ({
                    ...it,
                    category: docCategory,
                  }));
                  setUploadItems((prev) =>
                    docCategory === "PHOTOGRAPH"
                      ? enriched.slice(0, 1)
                      : [...prev, ...enriched].slice(0, 4)
                  );
                }}
                onRemoveItem={(localId) =>
                  setUploadItems((prev) =>
                    prev.filter((item) => item.localId !== localId)
                  )
                }
                onReplaceItem={(localId, item) =>
                  setUploadItems((prev) =>
                    prev.map((x) =>
                      x.localId === localId ? { ...item, category: docCategory } : x
                    )
                  )
                }
                onRetryItem={(localId) => void handleRetrySingleDoc(localId)}
              />

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={
                    uploading ||
                    uploadItems.filter((i) => i.file && i.status !== "INVALID")
                      .length === 0
                  }
                  className="glass-button-primary inline-flex h-10 items-center justify-center gap-2 px-5 text-xs font-semibold disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {uploading ? "Uploading privately..." : "Upload Selected Files"}
                </button>
              </div>
            </form>
          </GlassCard>

          <GlassCard>
            <SectionHeader title="Stored Documents" />
            <div className="mt-4">
              {data.documents.length === 0 ? (
                <EmptyState
                  icon={<Lock className="h-6 w-6" aria-hidden="true" />}
                  title="No verification documents stored"
                  description="Upload masked Aadhaar, company ID, photograph, or signed agreement using the private uploader above."
                />
              ) : (
                <div className="space-y-2.5">
                  {data.documents.map((d: any) => (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText
                          className="h-4 w-4 shrink-0 text-[var(--accent-ink)]"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-sm truncate">
                            {d.category.replace(/_/g, " ")}
                          </p>
                          <p className="text-[var(--text-secondary)] truncate">
                            {d.originalFileName} · {formatFileSize(d.fileSizeBytes)}
                            {d.maskedReference ? ` · Ref ${d.maskedReference}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          label={d.verificationStatus.replace(/_/g, " ")}
                          variant={statusToVariant(d.verificationStatus)}
                        />
                        {d.canAccess ? (
                          <button
                            type="button"
                            onClick={() => void handleOpenSignedDoc(d)}
                            className="glass-button-secondary inline-flex items-center gap-1 px-2.5 py-1.5 font-medium"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Preview
                          </button>
                        ) : (
                          <span className="text-[11px] text-[var(--text-secondary)]">
                            Owner only
                          </span>
                        )}
                        {d.verificationStatus !== "VERIFIED" && (
                          <button
                            type="button"
                            disabled={docActionLoading}
                            onClick={() => void handleVerifyDoc(d.id, "VERIFIED")}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#08704F] px-2.5 py-1.5 text-white hover:opacity-90 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />{" "}
                            Verify
                          </button>
                        )}
                        {d.verificationStatus !== "REJECTED" && (
                          <button
                            type="button"
                            disabled={docActionLoading}
                            onClick={() => setRejectDocId(d.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#B81D1D]/30 px-2.5 py-1.5 text-[var(--danger-ink)] hover:bg-[#B81D1D]/10 disabled:opacity-50"
                          >
                            <XCircle className="h-3 w-3" aria-hidden="true" />{" "}
                            Reject
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteDocId(d.id)}
                          aria-label={`Delete ${d.originalFileName}`}
                          className="glass-button-secondary p-1.5 text-[var(--danger-ink)] hover:bg-[#B81D1D]/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </GlassCard>
        </div>
      )}

      {tab === "rental" && (
        <GlassCard>
          <SectionHeader
            title="Cot Occupancy History"
            subtitle="Transfers preserve original anchor day & lock-in period"
          />
          <div className="mt-4">
            <TimelineList
              items={data.occupancies.map((o: any) => ({
                id: o.id,
                title: `${o.roomName} — ${o.bedCode}`,
                subtitle: o.transferReason || "Initial allocation",
                timestamp: `${formatIndianDate(o.startDate)} → ${
                  o.endDate ? formatIndianDate(o.endDate) : "Present"
                }`,
                badge: {
                  label: o.endDate ? "Completed" : "Current",
                  variant: o.endDate ? "neutral" : "success",
                },
                tone: o.endDate ? "neutral" : "success",
              }))}
            />
          </div>
        </GlassCard>
      )}

      {tab === "payments" && (
        <GlassCard>
          <SectionHeader title="Payment History" />
          <div className="mt-4">
            {data.payments.length === 0 ? (
              <EmptyState
                icon={<FileText className="h-6 w-6" aria-hidden="true" />}
                title="No payments recorded"
                description="Record a payment to see receipt PDFs and charge allocations here."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--glass-border)] text-xs text-[var(--text-secondary)]">
                    <tr>
                      <th scope="col" className="pb-2">
                        Date
                      </th>
                      <th scope="col" className="pb-2">
                        Category
                      </th>
                      <th scope="col" className="pb-2">
                        Method &amp; Ref
                      </th>
                      <th scope="col" className="pb-2 text-right">
                        Amount
                      </th>
                      <th scope="col" className="pb-2 text-right">
                        Receipt
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--glass-border)]">
                    {data.payments.map((p: any) => (
                      <tr
                        key={p.id}
                        className={p.isReversed ? "opacity-55 line-through" : ""}
                      >
                        <td className="py-2.5 text-xs tabular-nums">
                          {formatIndianDate(p.paymentDate)}
                        </td>
                        <td className="py-2.5 text-xs font-medium">
                          {p.paymentCategory.replace(/_/g, " ")}
                        </td>
                        <td className="py-2.5 text-xs text-[var(--text-secondary)]">
                          {p.paymentMethod}{" "}
                          {p.transactionRef ? `· ${p.transactionRef}` : ""}
                        </td>
                        <td className="py-2.5 text-right font-semibold tabular-nums">
                          <MoneyText paise={p.amountPaise} />
                        </td>
                        <td className="py-2.5 text-right">
                          {p.receiptId && (
                            <a
                              href={`/api/receipts/${p.receiptId}/pdf`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-ink)] hover:underline"
                            >
                              <Download className="h-3 w-3" aria-hidden="true" />{" "}
                              PDF
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </GlassCard>
      )}

      {tab === "electricity" && (
        <GlassCard>
          <SectionHeader
            title="Electricity Shares"
            subtitle="Equal shares across eligible overlapping tenancies"
          />
          <div className="mt-4">
            {electricityCharges.length === 0 ? (
              <EmptyState
                icon={<FileText className="h-6 w-6" aria-hidden="true" />}
                title="No electricity charges allocated"
                description="When an actual electricity bill is entered and confirmed, this resident's equal share appears here."
              />
            ) : (
              <div className="space-y-2">
                {electricityCharges.map((c: any) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">
                        {c.description}
                      </p>
                      <p className="text-[var(--text-secondary)]">
                        Due {formatIndianDate(c.dueDate)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <MoneyText
                        paise={c.outstandingPaise}
                        className="font-semibold"
                      />
                      <StatusBadge
                        label={c.status.replace(/_/g, " ")}
                        variant={statusToVariant(c.status)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </GlassCard>
      )}

      {tab === "deposit" && (
        <GlassCard>
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck
              className="h-5 w-5 text-[var(--accent-ink)]"
              aria-hidden="true"
            />
            <h2 className="heading-section">Security Deposit Ledger</h2>
          </div>
          <div className="mb-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <MetricCard
              label="Required Deposit"
              value={<MoneyText paise={fo.requiredDepositPaise} />}
            />
            <MetricCard
              label="Available Held"
              value={<MoneyText paise={fo.availableDepositPaise} />}
              tone="brand"
            />
            <MetricCard
              label="Pending Collection"
              value={<MoneyText paise={fo.pendingDepositPaise} />}
            />
          </div>
          {data.depositTxns.map((d: any) => (
            <div
              key={d.id}
              className="flex items-center justify-between border-t border-[var(--glass-border)] py-2.5 text-xs"
            >
              <div>
                <p className="font-semibold">{d.txnType.replace(/_/g, " ")}</p>
                <p className="text-[var(--text-secondary)]">
                  {d.reason || "—"} · {formatIndianDate(d.txnDate)}
                </p>
              </div>
              <MoneyText paise={d.amountPaise} showPlus className="font-semibold" />
            </div>
          ))}
        </GlassCard>
      )}

      {tab === "notice" && (
        <GlassCard className="space-y-4">
          <SectionHeader
            title="Notice & Final Settlements"
            actions={
              <Link
                href={`/checkout?tenancyId=${data.tenancy.id}`}
                className="glass-button-primary px-3.5 py-2 text-xs font-semibold"
              >
                Manage Notice / Checkout
              </Link>
            }
          />
          {data.notices.length === 0 && data.settlements.length === 0 && (
            <EmptyState
              icon={<FileText className="h-6 w-6" aria-hidden="true" />}
              title="No notice or checkout started"
              description="Submit a vacating notice or initiate settlement calculation when the resident plans to vacate."
            />
          )}
          {data.notices.map((n: any) => (
            <div
              key={n.id}
              className="rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold">
                  Submitted {formatIndianDate(n.submissionDate)}
                </span>
                <StatusBadge
                  label={n.status.replace(/_/g, " ")}
                  variant={statusToVariant(n.status)}
                />
              </div>
              <p className="mt-1 text-[var(--text-secondary)]">
                Expected vacating: {formatIndianDate(n.expectedVacatingDate)} ·
                Compliant from {formatIndianDate(n.fullyCompliantDate)} (7d
                tolerance: {formatIndianDate(n.earliestToleratedDate)})
              </p>
            </div>
          ))}
          {data.settlements.map((s: any) => (
            <div
              key={s.id}
              className="rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold">Settlement Status: {s.status}</span>
                <MoneyText
                  paise={s.settlementBalancePaise}
                  className="text-sm font-bold"
                />
              </div>
              {s.receipts?.[0] && (
                <a
                  href={`/api/receipts/${s.receipts[0].id}/pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1 font-medium text-[var(--accent-ink)] hover:underline"
                >
                  <Download className="h-3 w-3" /> Download Final Settlement
                  Statement (PDF)
                </a>
              )}
            </div>
          ))}
        </GlassCard>
      )}

      {tab === "complaints" && (
        <GlassCard>
          <SectionHeader
            title="Complaints & Incidents"
            actions={
              <Link
                href="/operations/complaints"
                className="text-xs font-medium text-[var(--accent-ink)] hover:underline"
              >
                Open Complaints Tracker
              </Link>
            }
          />
          <div className="mt-4">
            {data.complaints.length === 0 ? (
              <EmptyState
                icon={<FileText className="h-6 w-6" aria-hidden="true" />}
                title="No complaints recorded"
                description="Clean conduct record for this resident."
              />
            ) : (
              <div className="space-y-2">
                {data.complaints.map((c: any) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        {c.category} ({c.source})
                      </span>
                      <StatusBadge
                        label={c.status}
                        variant={statusToVariant(c.status)}
                      />
                    </div>
                    <p className="mt-1 text-[var(--text-secondary)]">
                      {c.description}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </GlassCard>
      )}

      {tab === "activity" && (
        <GlassCard>
          <SectionHeader title="Audit & Activity History" />
          <div className="mt-4">
            <TimelineList
              items={data.auditHistory.map((a: any) => ({
                id: a.id,
                title: a.action.replace(/_/g, " "),
                subtitle: `${a.actor?.fullName || a.actorRole}${
                  a.reason ? ` · ${a.reason}` : ""
                }`,
                timestamp: new Date(a.createdAt).toLocaleString("en-IN"),
                tone: "brand",
              }))}
            />
          </div>
        </GlassCard>
      )}

      <EditTenantDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        tenancyId={data.tenancy.id}
        onSaved={() => void loadProfile()}
      />

      <DocumentViewerModal
        target={viewerTarget}
        onClose={() => setViewerTarget(null)}
      />

      <ReasonPromptDialog
        open={Boolean(rejectDocId)}
        onClose={() => setRejectDocId(null)}
        onSubmit={(reason) => {
          if (rejectDocId) void handleVerifyDoc(rejectDocId, "REJECTED", reason);
        }}
        title="Reject Document"
        subtitle="Specify why this document could not be verified so the resident or family member can replace it"
        fieldLabel="Rejection Reason"
        placeholder="e.g. Blurry Aadhaar photo, last 4 digits unreadable"
        confirmLabel="Reject Document"
        destructive
        loading={docActionLoading}
      />

      <ConfirmDialog
        open={Boolean(deleteDocId)}
        onClose={() => setDeleteDocId(null)}
        onConfirm={() => void handleDeleteDoc()}
        loading={docActionLoading}
        title="Delete Stored Document"
        message="Permanently unlink and remove this private document from the tenant's verification vault?"
        consequences={[
          "Audit history preserves the deletion timestamp and actor.",
          "Upload a replacement document anytime from the Documents tab.",
        ]}
        confirmLabel="Delete Document"
        destructive
      />
    </div>
  );
}
