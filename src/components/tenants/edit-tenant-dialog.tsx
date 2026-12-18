"use client";

import React, { useEffect, useRef, useState } from "react";
import { Lock, Save } from "lucide-react";
import { ConfirmDialog, ModalDialog } from "@/components/ui/modal-dialog";
import {
  FormErrorSummary,
  InlineBanner,
  InlineFieldError,
  notify,
} from "@/components/ui/feedback";
import { SkeletonBlock } from "@/components/ui/primitives";
import {
  fromCaughtError,
  isValidIndianMobile,
  isValidOptionalEmail,
  readApiResponse,
} from "@/lib/errors/client-errors";
import { formatIndianDate } from "@/lib/dates/calendar";
import { formatINR } from "@/lib/money/paise";
import { useUnsavedChangesWarning } from "@/lib/hooks/use-unsaved-changes";

interface ContactDraft {
  contactType: "PARENT" | "GUARDIAN" | "LOCAL_REFERENCE";
  fullName: string;
  relationship: string;
  primaryPhone: string;
  isEmergencyContact: boolean;
}

interface TenantEditFormState {
  fullLegalName: string;
  preferredName: string;
  mobileNumber: string;
  altMobileNumber: string;
  email: string;
  permanentAddress: string;
  hometown: string;
  city: string;
  state: string;
  pinCode: string;
  occupation: string;
  personalNotes: string;
  companyName: string;
  employeeId: string;
  designation: string;
  officeAddress: string;
  parentType: "PARENT" | "GUARDIAN";
  parentName: string;
  parentRelationship: string;
  parentPhone: string;
  parentEmergency: boolean;
  localName: string;
  localRelationship: string;
  localPhone: string;
  localEmergency: boolean;
}

interface ProfileMeta {
  tenantCode: string;
  joiningDate: string;
  monthlyRentPaise: number;
  requiredDepositPaise: number;
  bedCode: string;
}

const EMPTY_FORM: TenantEditFormState = {
  fullLegalName: "",
  preferredName: "",
  mobileNumber: "",
  altMobileNumber: "",
  email: "",
  permanentAddress: "",
  hometown: "",
  city: "",
  state: "",
  pinCode: "",
  occupation: "",
  personalNotes: "",
  companyName: "",
  employeeId: "",
  designation: "",
  officeAddress: "",
  parentType: "PARENT",
  parentName: "",
  parentRelationship: "Father",
  parentPhone: "",
  parentEmergency: true,
  localName: "",
  localRelationship: "Colleague / Friend",
  localPhone: "",
  localEmergency: false,
};

export function EditTenantDialog({
  open,
  onClose,
  tenancyId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  tenancyId: string;
  onSaved?: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<TenantEditFormState>(EMPTY_FORM);
  const [initialSnapshot, setInitialSnapshot] = useState<string>("");
  const [meta, setMeta] = useState<ProfileMeta | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const isDirty = Boolean(initialSnapshot) && JSON.stringify(form) !== initialSnapshot;
  useUnsavedChangesWarning(open && isDirty);

  useEffect(() => {
    if (!open || !tenancyId) return;
    let cancelled = false;

    async function fetchDetail() {
      setLoading(true);
      setLoadError(null);
      setFieldErrors({});
      try {
        const res = await fetch(`/api/tenants/${tenancyId}`, { cache: "no-store" });
        const parsed = await readApiResponse<{
          tenant: {
            tenantCode: string;
            fullLegalName: string;
            preferredName: string | null;
            mobileNumber: string;
            altMobileNumber: string | null;
            email: string | null;
            permanentAddress: string;
            hometown: string | null;
            city: string | null;
            state: string | null;
            pinCode: string | null;
            occupation: string | null;
            personalNotes: string | null;
            employment: {
              companyName: string | null;
              employeeId: string | null;
              designation: string | null;
              officeAddress: string | null;
            } | null;
            contacts: Array<{
              contactType: "PARENT" | "GUARDIAN" | "LOCAL_REFERENCE";
              fullName: string;
              relationship: string;
              primaryPhone: string;
              isEmergencyContact: boolean;
            }>;
          };
          tenancy: {
            joiningDate: string;
            monthlyRentPaise: number;
            requiredDepositPaise: number;
            currentBed?: { code: string } | null;
          };
        }>(res, "Unable to load tenant profile for editing.");
        if (cancelled) return;
        if (!parsed.ok) {
          setLoadError(parsed.error.message);
          return;
        }
        const json = parsed.data;

        const t = json.tenant;
        const parent = t.contacts.find(
          (c) => c.contactType === "PARENT" || c.contactType === "GUARDIAN"
        );
        const local = t.contacts.find((c) => c.contactType === "LOCAL_REFERENCE");

        const loaded: TenantEditFormState = {
          fullLegalName: t.fullLegalName || "",
          preferredName: t.preferredName || "",
          mobileNumber: t.mobileNumber || "",
          altMobileNumber: t.altMobileNumber || "",
          email: t.email || "",
          permanentAddress: t.permanentAddress || "",
          hometown: t.hometown || "",
          city: t.city || "",
          state: t.state || "",
          pinCode: t.pinCode || "",
          occupation: t.occupation || "",
          personalNotes: t.personalNotes || "",
          companyName: t.employment?.companyName || "",
          employeeId: t.employment?.employeeId || "",
          designation: t.employment?.designation || "",
          officeAddress: t.employment?.officeAddress || "",
          parentType: parent?.contactType === "GUARDIAN" ? "GUARDIAN" : "PARENT",
          parentName: parent?.fullName || "",
          parentRelationship: parent?.relationship || "Father",
          parentPhone: parent?.primaryPhone || "",
          parentEmergency: parent ? parent.isEmergencyContact : true,
          localName: local?.fullName || "",
          localRelationship: local?.relationship || "Colleague / Friend",
          localPhone: local?.primaryPhone || "",
          localEmergency: local ? local.isEmergencyContact : false,
        };
        setForm(loaded);
        setInitialSnapshot(JSON.stringify(loaded));
        setMeta({
          tenantCode: t.tenantCode,
          joiningDate: json.tenancy.joiningDate,
          monthlyRentPaise: json.tenancy.monthlyRentPaise,
          requiredDepositPaise: json.tenancy.requiredDepositPaise,
          bedCode: json.tenancy.currentBed?.code || "Unassigned",
        });
      } catch (err) {
        if (!cancelled) {
          setLoadError(fromCaughtError(err).message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void fetchDetail();
    return () => {
      cancelled = true;
    };
  }, [open, tenancyId]);

  function setField<K extends keyof TenantEditFormState>(
    key: K,
    value: TenantEditFormState[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }

  function focusField(field: string) {
    const el = formRef.current?.querySelector<HTMLElement>(`[data-field="${field}"]`);
    el?.focus();
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function validate(): Record<string, string> {
    const errs: Record<string, string> = {};
    if (form.fullLegalName.trim().length < 2) {
      errs.fullLegalName = "Enter the tenant's full legal name.";
    }
    if (!isValidIndianMobile(form.mobileNumber)) {
      errs.mobileNumber = "Enter a valid 10-digit Indian mobile number.";
    }
    if (form.altMobileNumber.trim() && !isValidIndianMobile(form.altMobileNumber)) {
      errs.altMobileNumber = "Enter a valid 10-digit alternate mobile number.";
    }
    if (!isValidOptionalEmail(form.email)) {
      errs.email = "Enter a valid email address or leave blank.";
    }
    if (form.permanentAddress.trim().length < 4) {
      errs.permanentAddress = "Enter the permanent residential address.";
    }
    if (form.pinCode.trim() && !/^\d{6}$/.test(form.pinCode.trim())) {
      errs.pinCode = "PIN code must be 6 digits.";
    }
    if (form.parentName.trim() || form.parentPhone.trim()) {
      if (form.parentName.trim().length < 2) {
        errs.parentName = "Enter the parent or guardian name.";
      }
      if (!isValidIndianMobile(form.parentPhone)) {
        errs.parentPhone = "Enter a valid 10-digit parent or guardian mobile number.";
      }
    }
    if (form.localName.trim() || form.localPhone.trim()) {
      if (form.localName.trim().length < 2) {
        errs.localName = "Enter the local reference contact name.";
      }
      if (!isValidIndianMobile(form.localPhone)) {
        errs.localPhone = "Enter a valid 10-digit local reference mobile number.";
      }
    }
    return errs;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      const firstKey = Object.keys(errs)[0];
      if (firstKey) focusField(firstKey);
      return;
    }

    const contacts: ContactDraft[] = [];
    if (form.parentName.trim() && form.parentPhone.trim()) {
      contacts.push({
        contactType: form.parentType,
        fullName: form.parentName.trim(),
        relationship: form.parentRelationship.trim() || "Parent",
        primaryPhone: form.parentPhone.trim(),
        isEmergencyContact: form.parentEmergency,
      });
    }
    if (form.localName.trim() && form.localPhone.trim()) {
      contacts.push({
        contactType: "LOCAL_REFERENCE",
        fullName: form.localName.trim(),
        relationship: form.localRelationship.trim() || "Local Reference",
        primaryPhone: form.localPhone.trim(),
        isEmergencyContact: form.localEmergency,
      });
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/tenants/${tenancyId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullLegalName: form.fullLegalName.trim(),
          preferredName: form.preferredName.trim() || null,
          mobileNumber: form.mobileNumber.trim(),
          altMobileNumber: form.altMobileNumber.trim() || null,
          email: form.email.trim() || null,
          permanentAddress: form.permanentAddress.trim(),
          hometown: form.hometown.trim() || null,
          city: form.city.trim() || null,
          state: form.state.trim() || null,
          pinCode: form.pinCode.trim() || null,
          occupation: form.occupation.trim() || null,
          personalNotes: form.personalNotes.trim() || null,
          companyName: form.companyName.trim() || null,
          employeeId: form.employeeId.trim() || null,
          designation: form.designation.trim() || null,
          officeAddress: form.officeAddress.trim() || null,
          contacts,
        }),
      });
      const parsed = await readApiResponse(res, "Unable to save tenant details.");
      if (!parsed.ok) {
        if (parsed.error.fieldErrors) {
          setFieldErrors((prev) => ({ ...prev, ...parsed.error.fieldErrors }));
        }
        notify.error(parsed.error.title, parsed.error.message);
        return;
      }
      notify.success("Tenant details updated", `${form.fullLegalName.trim()} saved and logged.`);
      setInitialSnapshot(JSON.stringify(form));
      onSaved?.();
      onClose();
    } catch (err) {
      const info = fromCaughtError(err);
      if (info.fieldErrors) {
        setFieldErrors((prev) => ({ ...prev, ...info.fieldErrors }));
      }
      notify.error(info.title, info.message);
    } finally {
      setSaving(false);
    }
  }

  function requestClose() {
    if (saving) return;
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  }

  const FIELD_LABELS: Record<string, string> = {
    fullLegalName: "Full Legal Name",
    mobileNumber: "Mobile Number",
    altMobileNumber: "Alternate Mobile",
    email: "Email Address",
    permanentAddress: "Permanent Address",
    pinCode: "PIN Code",
    parentName: "Parent/Guardian Name",
    parentPhone: "Parent/Guardian Mobile",
    localName: "Local Reference Name",
    localPhone: "Local Reference Mobile",
  };

  const summaryErrors = Object.entries(fieldErrors).map(([field, message]) => ({
    field,
    label: FIELD_LABELS[field] || field,
    message,
  }));

  return (
    <>
      <ModalDialog
        open={open}
        onClose={requestClose}
        title="Edit Tenant Profile"
        subtitle={
          meta
            ? `${meta.tenantCode} · Cot ${meta.bedCode}`
            : "Update personal, employment, and contact information"
        }
        maxWidthClass="w-full max-w-2xl"
      >
        {loading ? (
          <div className="space-y-3 py-2">
            <SkeletonBlock className="h-12 w-full" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SkeletonBlock className="h-10 w-full" />
              <SkeletonBlock className="h-10 w-full" />
              <SkeletonBlock className="h-10 w-full" />
              <SkeletonBlock className="h-10 w-full" />
            </div>
          </div>
        ) : loadError ? (
          <InlineBanner tone="danger" title="Could not load tenant profile" description={loadError} />
        ) : (
          <form ref={formRef} noValidate onSubmit={handleSubmit} className="space-y-5">
            {meta && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3 text-xs text-[var(--text-secondary)]">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-ink)]" aria-hidden="true" />
                <div>
                  <p className="font-medium text-[var(--text-primary)]">
                    Protected Financial Terms ({formatIndianDate(meta.joiningDate)} · Rent{" "}
                    {formatINR(meta.monthlyRentPaise)} · Deposit {formatINR(meta.requiredDepositPaise)})
                  </p>
                  <p className="mt-0.5">
                    Joining date, rental cycle anchor, rent rate, and historical balances cannot be
                    altered from profile editing.
                  </p>
                </div>
              </div>
            )}

            <FormErrorSummary errors={summaryErrors} onFocusField={focusField} />

            {/* Personal Details */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Personal Information
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Full Legal Name *</label>
                  <input
                    data-field="fullLegalName"
                    value={form.fullLegalName}
                    onChange={(e) => setField("fullLegalName", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.fullLegalName)}
                    className={`glass-input h-10 w-full px-3 text-sm ${
                      fieldErrors.fullLegalName ? "!border-[#B81D1D]" : ""
                    }`}
                  />
                  <InlineFieldError message={fieldErrors.fullLegalName} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Preferred Name (Optional)</label>
                  <input
                    value={form.preferredName}
                    onChange={(e) => setField("preferredName", e.target.value)}
                    className="glass-input h-10 w-full px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Mobile Number *</label>
                  <input
                    data-field="mobileNumber"
                    inputMode="tel"
                    value={form.mobileNumber}
                    onChange={(e) => setField("mobileNumber", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.mobileNumber)}
                    className={`glass-input h-10 w-full px-3 text-sm ${
                      fieldErrors.mobileNumber ? "!border-[#B81D1D]" : ""
                    }`}
                  />
                  <InlineFieldError message={fieldErrors.mobileNumber} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    Alternate Mobile (Optional)
                  </label>
                  <input
                    data-field="altMobileNumber"
                    inputMode="tel"
                    value={form.altMobileNumber}
                    onChange={(e) => setField("altMobileNumber", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.altMobileNumber)}
                    className={`glass-input h-10 w-full px-3 text-sm ${
                      fieldErrors.altMobileNumber ? "!border-[#B81D1D]" : ""
                    }`}
                  />
                  <InlineFieldError message={fieldErrors.altMobileNumber} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Email (Optional)</label>
                  <input
                    data-field="email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setField("email", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.email)}
                    className={`glass-input h-10 w-full px-3 text-sm ${
                      fieldErrors.email ? "!border-[#B81D1D]" : ""
                    }`}
                  />
                  <InlineFieldError message={fieldErrors.email} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Occupation (Optional)</label>
                  <input
                    value={form.occupation}
                    onChange={(e) => setField("occupation", e.target.value)}
                    className="glass-input h-10 w-full px-3 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium">Permanent Address *</label>
                  <input
                    data-field="permanentAddress"
                    value={form.permanentAddress}
                    onChange={(e) => setField("permanentAddress", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.permanentAddress)}
                    className={`glass-input h-10 w-full px-3 text-sm ${
                      fieldErrors.permanentAddress ? "!border-[#B81D1D]" : ""
                    }`}
                  />
                  <InlineFieldError message={fieldErrors.permanentAddress} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Hometown</label>
                  <input
                    value={form.hometown}
                    onChange={(e) => setField("hometown", e.target.value)}
                    className="glass-input h-10 w-full px-3 text-sm"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">City</label>
                    <input
                      value={form.city}
                      onChange={(e) => setField("city", e.target.value)}
                      className="glass-input h-10 w-full px-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">State</label>
                    <input
                      value={form.state}
                      onChange={(e) => setField("state", e.target.value)}
                      className="glass-input h-10 w-full px-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">PIN Code</label>
                    <input
                      data-field="pinCode"
                      inputMode="numeric"
                      maxLength={6}
                      value={form.pinCode}
                      onChange={(e) => setField("pinCode", e.target.value)}
                      aria-invalid={Boolean(fieldErrors.pinCode)}
                      className={`glass-input h-10 w-full px-2.5 text-sm ${
                        fieldErrors.pinCode ? "!border-[#B81D1D]" : ""
                      }`}
                    />
                  </div>
                </div>
                <InlineFieldError message={fieldErrors.pinCode} />
              </div>
            </div>

            {/* Employment */}
            <div className="space-y-3 border-t border-[var(--glass-border)] pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Employment Details
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Company / Employer</label>
                  <input
                    value={form.companyName}
                    onChange={(e) => setField("companyName", e.target.value)}
                    className="glass-input h-10 w-full px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Employee ID</label>
                  <input
                    value={form.employeeId}
                    onChange={(e) => setField("employeeId", e.target.value)}
                    className="glass-input h-10 w-full px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Designation</label>
                  <input
                    value={form.designation}
                    onChange={(e) => setField("designation", e.target.value)}
                    className="glass-input h-10 w-full px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Office Location / MIDC</label>
                  <input
                    value={form.officeAddress}
                    onChange={(e) => setField("officeAddress", e.target.value)}
                    className="glass-input h-10 w-full px-3 text-sm"
                  />
                </div>
              </div>
            </div>

            {/* Contacts */}
            <div className="space-y-3 border-t border-[var(--glass-border)] pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Parent / Guardian & Local Reference
              </h3>
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Parent / Guardian Type</label>
                  <select
                    value={form.parentType}
                    onChange={(e) =>
                      setField("parentType", e.target.value as "PARENT" | "GUARDIAN")
                    }
                    className="glass-input h-10 w-full px-3 text-sm"
                  >
                    <option value="PARENT">Parent</option>
                    <option value="GUARDIAN">Guardian</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Relationship</label>
                  <input
                    value={form.parentRelationship}
                    onChange={(e) => setField("parentRelationship", e.target.value)}
                    className="glass-input h-10 w-full px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Contact Full Name</label>
                  <input
                    data-field="parentName"
                    value={form.parentName}
                    onChange={(e) => setField("parentName", e.target.value)}
                    className={`glass-input h-10 w-full px-3 text-sm ${
                      fieldErrors.parentName ? "!border-[#B81D1D]" : ""
                    }`}
                  />
                  <InlineFieldError message={fieldErrors.parentName} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Mobile Number</label>
                  <input
                    data-field="parentPhone"
                    inputMode="tel"
                    value={form.parentPhone}
                    onChange={(e) => setField("parentPhone", e.target.value)}
                    className={`glass-input h-10 w-full px-3 text-sm ${
                      fieldErrors.parentPhone ? "!border-[#B81D1D]" : ""
                    }`}
                  />
                  <InlineFieldError message={fieldErrors.parentPhone} />
                </div>
                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={form.parentEmergency}
                    onChange={(e) => setField("parentEmergency", e.target.checked)}
                    className="h-4 w-4 accent-[#1F1A71]"
                  />
                  Designate as primary emergency contact
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Local Reference Name</label>
                  <input
                    data-field="localName"
                    value={form.localName}
                    onChange={(e) => setField("localName", e.target.value)}
                    className={`glass-input h-10 w-full px-3 text-sm ${
                      fieldErrors.localName ? "!border-[#B81D1D]" : ""
                    }`}
                  />
                  <InlineFieldError message={fieldErrors.localName} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Local Reference Mobile</label>
                  <input
                    data-field="localPhone"
                    inputMode="tel"
                    value={form.localPhone}
                    onChange={(e) => setField("localPhone", e.target.value)}
                    className={`glass-input h-10 w-full px-3 text-sm ${
                      fieldErrors.localPhone ? "!border-[#B81D1D]" : ""
                    }`}
                  />
                  <InlineFieldError message={fieldErrors.localPhone} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Relationship</label>
                  <input
                    value={form.localRelationship}
                    onChange={(e) => setField("localRelationship", e.target.value)}
                    className="glass-input h-10 w-full px-3 text-sm"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={form.localEmergency}
                      onChange={(e) => setField("localEmergency", e.target.checked)}
                      className="h-4 w-4 accent-[#1F1A71]"
                    />
                    Also emergency contact
                  </label>
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Notes (Optional)</label>
              <textarea
                rows={2}
                value={form.personalNotes}
                onChange={(e) => setField("personalNotes", e.target.value)}
                className="glass-input w-full p-3 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--glass-border)] pt-4">
              <button
                type="button"
                onClick={requestClose}
                disabled={saving}
                className="glass-button-secondary px-4 py-2 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="glass-button-primary inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold disabled:opacity-50"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {saving ? "Saving tenant..." : "Save Changes"}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      <ConfirmDialog
        open={confirmDiscardOpen}
        onClose={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          onClose();
        }}
        title="Discard unsaved tenant edits?"
        message="You have made changes to this tenant's profile that have not been saved yet."
        confirmLabel="Discard Changes"
        destructive
      />
    </>
  );
}
