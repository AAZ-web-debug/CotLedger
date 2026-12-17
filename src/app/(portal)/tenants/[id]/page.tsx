"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  ShieldCheck,
  Upload,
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
import { formatIndianDate } from "@/lib/dates/calendar";
import { toast } from "sonner";

type ProfileTab =
  | "overview"
  | "personal"
  | "contacts"
  | "documents"
  | "rental"
  | "payments"
  | "deposit"
  | "notice"
  | "complaints"
  | "activity";

export default function TenantProfilePage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<ProfileTab>("overview");

  // Document upload
  const [docCategory, setDocCategory] = useState("MASKED_AADHAAR");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docMaskedRef, setDocMaskedRef] = useState("");
  const [uploading, setUploading] = useState(false);

  // Edit personal
  const [editingPersonal, setEditingPersonal] = useState(false);
  const [editName, setEditName] = useState("");
  const [editMobile, setEditMobile] = useState("");
  const [editAddr, setEditAddr] = useState("");
  const [editCompany, setEditCompany] = useState("");
  const [editNotes, setEditNotes] = useState("");

  async function loadProfile() {
    try {
      const res = await fetch(`/api/tenants/${id}`);
      if (!res.ok) throw new Error();
      const json = await res.json();
      setData(json);
      setEditName(json.tenant.fullLegalName);
      setEditMobile(json.tenant.mobileNumber);
      setEditAddr(json.tenant.permanentAddress);
      setEditCompany(json.tenant.employment?.companyName || "");
      setEditNotes(json.tenant.personalNotes || "");
    } catch {
      toast.error("Failed to load tenant profile");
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

  async function handleUploadDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!docFile || !data) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", docFile);
      fd.append("tenantId", data.tenant.id);
      fd.append("tenancyId", data.tenancy.id);
      fd.append("category", docCategory);
      if (docMaskedRef) fd.append("maskedReference", docMaskedRef);
      const res = await fetch("/api/documents", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success("Document uploaded privately");
      setDocFile(null);
      setDocMaskedRef("");
      loadProfile();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleOpenSignedDoc(docId: string) {
    try {
      const res = await fetch(`/api/documents/${docId}/signed-url`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      window.open(json.signedUrl, "_blank", "noopener");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Access denied");
    }
  }

  async function handleVerifyDoc(docId: string, status: "VERIFIED" | "REJECTED") {
    try {
      const res = await fetch(`/api/documents/${docId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast.success(`Document marked ${status.toLowerCase()}`);
      loadProfile();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    }
  }

  async function handleSavePersonal(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch(`/api/tenants/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullLegalName: editName,
          mobileNumber: editMobile,
          permanentAddress: editAddr,
          companyName: editCompany,
          personalNotes: editNotes,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success("Tenant details updated");
      setEditingPersonal(false);
      loadProfile();
    } catch {
      toast.error("Failed to update tenant");
    }
  }

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-14 w-80" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  const fo = data.financialOverview;

  const tabs: Array<{ id: ProfileTab; label: string }> = [
    { id: "overview", label: "Overview" },
    { id: "personal", label: "Personal Info" },
    { id: "contacts", label: "Contacts" },
    { id: "documents", label: `Documents (${data.documents.length})` },
    { id: "rental", label: "Rental History" },
    { id: "payments", label: `Payments (${data.payments.length})` },
    { id: "deposit", label: "Deposit" },
    { id: "notice", label: "Notice & Checkout" },
    { id: "complaints", label: `Complaints (${data.complaints.length})` },
    { id: "activity", label: "Activity History" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={data.tenant.fullLegalName}
        subtitle={`${data.tenant.tenantCode} • ${data.tenancy.currentBed?.code ?? "Vacated"} • Joined ${formatIndianDate(data.tenancy.joiningDate)}`}
        actions={
          <>
            <StatusBadge
              label={data.tenancy.status.replace(/_/g, " ")}
              variant={statusToVariant(data.tenancy.status)}
            />
            <Link
              href={`/rent-payments?action=record&tenancyId=${data.tenancy.id}`}
              className="btn-primary px-4 py-2 text-xs font-semibold"
            >
              Record Payment
            </Link>
            {data.tenancy.status !== "VACATED" && (
              <Link
                href={`/checkout?tenancyId=${data.tenancy.id}`}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-elevated)]"
              >
                Checkout / Notice
              </Link>
            )}
          </>
        }
      />

      {/* Profile Tabs */}
      <div className="surface-card p-2 overflow-x-auto">
        <div className="flex gap-1 min-w-max">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                tab === t.id
                  ? "bg-blue-600 text-white"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "overview" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs text-[var(--text-secondary)]">Gross Outstanding</p>
              <p className="mt-1 text-xl font-semibold text-amber-600 dark:text-amber-400">
                <MoneyText paise={fo.grossOutstandingPaise} />
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Rent <MoneyText paise={fo.totalRentOutstandingPaise} /> • Elec{" "}
                <MoneyText paise={fo.electricityOutstandingPaise} />
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[var(--text-secondary)]">Available Security Deposit</p>
              <p className="mt-1 text-xl font-semibold text-blue-600 dark:text-blue-400">
                <MoneyText paise={fo.availableDepositPaise} />
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Required <MoneyText paise={fo.requiredDepositPaise} /> • Pending{" "}
                <MoneyText paise={fo.pendingDepositPaise} />
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[var(--text-secondary)]">Net Recoverable Beyond Deposit</p>
              <p className="mt-1 text-xl font-semibold">
                <MoneyText paise={fo.netRecoverableBeyondDepositPaise} />
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Unapplied credits: <MoneyText paise={fo.unappliedCreditsPaise} />
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[var(--text-secondary)]">6-Month Minimum Stay</p>
              <p className="mt-1 text-base font-semibold">
                {formatIndianDate(data.tenancy.minimumStayCompletionDate)}
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Anchor day: {data.tenancy.rentCycleAnchorDay} • Rent{" "}
                <MoneyText paise={data.tenancy.monthlyRentPaise} />/mo
              </p>
            </Card>
          </div>

          <Card>
            <h2 className="mb-3 text-base font-semibold">Charges &amp; Billing Schedule</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                  <tr>
                    <th scope="col" className="pb-2">Charge</th>
                    <th scope="col" className="pb-2">Due Date</th>
                    <th scope="col" className="pb-2 text-right">Amount</th>
                    <th scope="col" className="pb-2 text-right">Paid</th>
                    <th scope="col" className="pb-2 text-right">Outstanding</th>
                    <th scope="col" className="pb-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {data.charges.map((c: any) => (
                    <tr key={c.id}>
                      <td className="py-2 text-xs font-medium">{c.description}</td>
                      <td className="py-2 text-xs text-[var(--text-secondary)]">{formatIndianDate(c.dueDate)}</td>
                      <td className="py-2 text-right"><MoneyText paise={c.adjustedAmountPaise} /></td>
                      <td className="py-2 text-right"><MoneyText paise={c.paidPaise} /></td>
                      <td className="py-2 text-right font-semibold"><MoneyText paise={c.outstandingPaise} /></td>
                      <td className="py-2">
                        <StatusBadge label={c.status.replace(/_/g, " ")} variant={statusToVariant(c.status)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === "personal" && (
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold">Personal &amp; Employment Details</h2>
            <button
              type="button"
              onClick={() => setEditingPersonal((v) => !v)}
              className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium"
            >
              {editingPersonal ? "Cancel Edit" : "Edit Details"}
            </button>
          </div>
          {editingPersonal ? (
            <form onSubmit={handleSavePersonal} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Full Legal Name</label>
                <input value={editName} onChange={(e) => setEditName(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Mobile Number</label>
                <input value={editMobile} onChange={(e) => setEditMobile(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Company Name</label>
                <input value={editCompany} onChange={(e) => setEditCompany(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Permanent Address</label>
                <textarea rows={2} value={editAddr} onChange={(e) => setEditAddr(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium">Personal Notes</label>
                <textarea rows={2} value={editNotes} onChange={(e) => setEditNotes(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-sm" />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <button type="submit" className="btn-primary px-4 py-2 text-xs font-semibold">Save Changes</button>
              </div>
            </form>
          ) : (
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
              <div><dt className="text-xs text-[var(--text-secondary)]">Mobile</dt><dd className="font-medium">{data.tenant.mobileNumber}</dd></div>
              <div><dt className="text-xs text-[var(--text-secondary)]">Email</dt><dd className="font-medium">{data.tenant.email || "—"}</dd></div>
              <div><dt className="text-xs text-[var(--text-secondary)]">Company</dt><dd className="font-medium">{data.tenant.employment?.companyName || "—"} {data.tenant.employment?.employeeId ? `(${data.tenant.employment.employeeId})` : ""}</dd></div>
              <div><dt className="text-xs text-[var(--text-secondary)]">Occupation</dt><dd className="font-medium">{data.tenant.occupation || "—"}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-[var(--text-secondary)]">Permanent Address</dt><dd className="font-medium">{data.tenant.permanentAddress}</dd></div>
            </dl>
          )}
        </Card>
      )}

      {tab === "contacts" && (
        <Card>
          <h2 className="mb-3 text-base font-semibold">Parent, Local Reference &amp; Emergency Contacts</h2>
          {data.tenant.contacts.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No contacts recorded yet.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {data.tenant.contacts.map((c: any) => (
                <div key={c.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">{c.fullName}</span>
                    {c.isEmergencyContact && <StatusBadge label="Emergency Contact" variant="danger" />}
                  </div>
                  <p className="mt-1 text-[var(--text-secondary)]">{c.contactType.replace(/_/g, " ")} • {c.relationship}</p>
                  <p className="mt-1 font-medium">{c.primaryPhone}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === "documents" && (
        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 text-base font-semibold">Upload Private Verification Document</h2>
            <form onSubmit={handleUploadDoc} className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-end">
              <div>
                <label className="mb-1 block text-xs font-medium">Category</label>
                <select value={docCategory} onChange={(e) => setDocCategory(e.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs">
                  <option value="PHOTOGRAPH">Tenant Photograph</option>
                  <option value="MASKED_AADHAAR">Masked Aadhaar</option>
                  <option value="ALT_IDENTITY_PROOF">Alternative ID Proof</option>
                  <option value="BIODATA">Biodata</option>
                  <option value="COMPANY_ID">Company ID</option>
                  <option value="EMPLOYMENT_VERIFICATION">Employment Verification</option>
                  <option value="RENTAL_AGREEMENT">Rental Agreement</option>
                  <option value="POLICE_VERIFICATION">Police Verification</option>
                  <option value="PAYMENT_PROOF">Payment Proof</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Last 4 Digits Ref (optional)</label>
                <input maxLength={4} value={docMaskedRef} onChange={(e) => setDocMaskedRef(e.target.value.replace(/\D/g, ""))} placeholder="1234" className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">File (PDF/JPG/PNG/WebP)</label>
                <input type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setDocFile(e.target.files?.[0] || null)} className="block w-full text-xs" />
              </div>
              <button type="submit" disabled={uploading || !docFile} className="btn-primary inline-flex h-10 items-center justify-center gap-1.5 px-4 text-xs font-semibold">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {uploading ? "Uploading..." : "Upload Privately"}
              </button>
            </form>
          </Card>

          <Card>
            <h2 className="mb-3 text-base font-semibold">Stored Documents</h2>
            {data.documents.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No documents uploaded yet.</p>
            ) : (
              <div className="space-y-2">
                {data.documents.map((d: any) => (
                  <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                    <div className="flex items-center gap-2.5">
                      <FileText className="h-4 w-4 text-blue-600" aria-hidden="true" />
                      <div>
                        <p className="font-semibold text-sm">{d.category.replace(/_/g, " ")}</p>
                        <p className="text-[var(--text-secondary)]">
                          {d.originalFileName} • {Math.round(d.fileSizeBytes / 1024)} KB
                          {d.maskedReference ? ` • Ref ${d.maskedReference}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge label={d.verificationStatus.replace(/_/g, " ")} variant={statusToVariant(d.verificationStatus)} />
                      {d.canAccess ? (
                        <button type="button" onClick={() => handleOpenSignedDoc(d.id)} className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 font-medium hover:bg-[var(--bg-elevated)]">
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          View (60s URL)
                        </button>
                      ) : (
                        <span className="text-[11px] text-[var(--text-secondary)]">Restricted</span>
                      )}
                      {d.verificationStatus !== "VERIFIED" && (
                        <button type="button" onClick={() => handleVerifyDoc(d.id, "VERIFIED")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-white">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Verify
                        </button>
                      )}
                      {d.verificationStatus !== "REJECTED" && (
                        <button type="button" onClick={() => handleVerifyDoc(d.id, "REJECTED")} className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-red-600">
                          <XCircle className="h-3 w-3" aria-hidden="true" /> Reject
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "rental" && (
        <Card>
          <h2 className="mb-3 text-base font-semibold">Cot Occupancy History</h2>
          <div className="space-y-2">
            {data.occupancies.map((o: any) => (
              <div key={o.id} className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                <div>
                  <p className="font-semibold text-sm">{o.roomName} — {o.bedCode}</p>
                  <p className="text-[var(--text-secondary)]">{o.transferReason || "Initial allocation"}</p>
                </div>
                <p className="font-medium">
                  {formatIndianDate(o.startDate)} → {o.endDate ? formatIndianDate(o.endDate) : "Present"}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "payments" && (
        <Card>
          <h2 className="mb-3 text-base font-semibold">Payment History</h2>
          {data.payments.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No payments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                  <tr>
                    <th scope="col" className="pb-2">Date</th>
                    <th scope="col" className="pb-2">Category</th>
                    <th scope="col" className="pb-2">Method &amp; Ref</th>
                    <th scope="col" className="pb-2 text-right">Amount</th>
                    <th scope="col" className="pb-2 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {data.payments.map((p: any) => (
                    <tr key={p.id} className={p.isReversed ? "opacity-55 line-through" : ""}>
                      <td className="py-2 text-xs">{formatIndianDate(p.paymentDate)}</td>
                      <td className="py-2 text-xs font-medium">{p.paymentCategory.replace(/_/g, " ")}</td>
                      <td className="py-2 text-xs text-[var(--text-secondary)]">{p.paymentMethod} {p.transactionRef ? `• ${p.transactionRef}` : ""}</td>
                      <td className="py-2 text-right font-semibold"><MoneyText paise={p.amountPaise} /></td>
                      <td className="py-2 text-right">
                        {p.receiptId && (
                          <a href={`/api/receipts/${p.receiptId}/pdf`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline">
                            <Download className="h-3 w-3" aria-hidden="true" /> PDF
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "deposit" && (
        <Card>
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-blue-600" aria-hidden="true" />
            <h2 className="text-base font-semibold">Security Deposit Ledger</h2>
          </div>
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-xl bg-[var(--bg-elevated)] p-3">
              <p className="text-[var(--text-secondary)]">Required</p>
              <p className="mt-1 text-base font-semibold"><MoneyText paise={fo.requiredDepositPaise} /></p>
            </div>
            <div className="rounded-xl bg-[var(--bg-elevated)] p-3">
              <p className="text-[var(--text-secondary)]">Available Held</p>
              <p className="mt-1 text-base font-semibold text-blue-600"><MoneyText paise={fo.availableDepositPaise} /></p>
            </div>
            <div className="rounded-xl bg-[var(--bg-elevated)] p-3">
              <p className="text-[var(--text-secondary)]">Pending Deposit</p>
              <p className="mt-1 text-base font-semibold"><MoneyText paise={fo.pendingDepositPaise} /></p>
            </div>
          </div>
          {data.depositTxns.map((d: any) => (
            <div key={d.id} className="flex items-center justify-between border-t border-[var(--border-subtle)] py-2.5 text-xs">
              <div>
                <p className="font-semibold">{d.txnType.replace(/_/g, " ")}</p>
                <p className="text-[var(--text-secondary)]">{d.reason || "—"} • {formatIndianDate(d.txnDate)}</p>
              </div>
              <MoneyText paise={d.amountPaise} showPlus className="font-semibold" />
            </div>
          ))}
        </Card>
      )}

      {tab === "notice" && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Notice &amp; Final Settlements</h2>
            <Link href={`/checkout?tenancyId=${data.tenancy.id}`} className="btn-primary px-3.5 py-1.5 text-xs font-semibold">
              Manage Notice / Checkout
            </Link>
          </div>
          {data.notices.map((n: any) => (
            <div key={n.id} className="rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Submitted {formatIndianDate(n.submissionDate)}</span>
                <StatusBadge label={n.status.replace(/_/g, " ")} variant={statusToVariant(n.status)} />
              </div>
              <p className="mt-1 text-[var(--text-secondary)]">
                Expected vacating: {formatIndianDate(n.expectedVacatingDate)} • Compliant from {formatIndianDate(n.fullyCompliantDate)} (7d tolerance: {formatIndianDate(n.earliestToleratedDate)})
              </p>
            </div>
          ))}
          {data.settlements.map((s: any) => (
            <div key={s.id} className="rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Settlement Status: {s.status}</span>
                <MoneyText paise={s.settlementBalancePaise} className="text-sm font-bold" />
              </div>
              {s.receipts?.[0] && (
                <a href={`/api/receipts/${s.receipts[0].id}/pdf`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-blue-600 hover:underline">
                  <Download className="h-3 w-3" /> Download Final Settlement Statement (PDF)
                </a>
              )}
            </div>
          ))}
        </Card>
      )}

      {tab === "complaints" && (
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold">Complaints &amp; Incidents</h2>
            <Link href="/operations/complaints" className="text-xs text-blue-600 hover:underline">
              Open Complaints Tracker
            </Link>
          </div>
          {data.complaints.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No complaints recorded.</p>
          ) : (
            <div className="space-y-2">
              {data.complaints.map((c: any) => (
                <div key={c.id} className="rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{c.category} ({c.source})</span>
                    <StatusBadge label={c.status} variant={statusToVariant(c.status)} />
                  </div>
                  <p className="mt-1 text-[var(--text-secondary)]">{c.description}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === "activity" && (
        <Card>
          <h2 className="mb-3 text-base font-semibold">Audit &amp; Activity History</h2>
          <div className="space-y-2">
            {data.auditHistory.map((a: any) => (
              <div key={a.id} className="flex items-center justify-between border-b border-[var(--border-subtle)] py-2 text-xs">
                <div>
                  <p className="font-semibold">{a.action.replace(/_/g, " ")}</p>
                  <p className="text-[var(--text-secondary)]">{a.actor?.fullName || a.actorRole} {a.reason ? `• ${a.reason}` : ""}</p>
                </div>
                <span className="text-[var(--text-secondary)]">{new Date(a.createdAt).toLocaleString("en-IN")}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
