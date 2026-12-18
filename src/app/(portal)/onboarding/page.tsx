"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BedDouble,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  Save,
  ShieldCheck,
} from "lucide-react";
import {
  GlassCard,
  MoneyText,
  PageHeader,
  StatusBadge,
  statusToVariant,
} from "@/components/ui/primitives";
import {
  FormErrorSummary,
  InlineBanner,
  InlineFieldError,
  notify,
} from "@/components/ui/feedback";
import { ConfirmDialog } from "@/components/ui/modal-dialog";
import {
  DocumentUploadZone,
  type ManagedDocumentItem,
  xhrUploadTenantDocument,
} from "@/components/documents/document-uploader";
import {
  formatIndianDate,
  getMinimumStayCompletionDate,
  getRentalCycle,
  parseLocalDate,
  todayIST,
} from "@/lib/dates/calendar";
import {
  fromCaughtError,
  isValidIndianMobile,
  isValidOptionalEmail,
  readApiResponse,
} from "@/lib/errors/client-errors";
import { useUnsavedChangesWarning } from "@/lib/hooks/use-unsaved-changes";
import { rupeesToPaise } from "@/lib/money/paise";

const STEPS = [
  "Personal",
  "Contacts",
  "Cot Allocation",
  "Terms & Schedule",
  "Documents",
  "Initial Payment",
  "Review & Confirm",
];

const DOC_SLOTS: Array<{
  category: "PHOTOGRAPH" | "MASKED_AADHAAR" | "COMPANY_ID" | "BIODATA";
  title: string;
  description: string;
  imagesOnly?: boolean;
  multiple?: boolean;
  cameraFacing?: "user" | "environment";
}> = [
  {
    category: "PHOTOGRAPH",
    title: "Tenant Photograph",
    description: "Clear front-facing portrait for cot & security records.",
    imagesOnly: true,
    cameraFacing: "user",
  },
  {
    category: "MASKED_AADHAAR",
    title: "Masked Aadhaar / Identity Proof",
    description:
      "Prefer masked Aadhaar showing only the last 4 digits. Supports front & back images or PDF.",
    multiple: true,
    cameraFacing: "environment",
  },
  {
    category: "COMPANY_ID",
    title: "Company ID / Employment Proof",
    description: "Corporate ID card or offer verification PDF/image.",
    multiple: true,
    cameraFacing: "environment",
  },
  {
    category: "BIODATA",
    title: "Biodata / Resume",
    description: "Optional resident background sheet or resume.",
    multiple: true,
    cameraFacing: "environment",
  },
];

function OnboardingWizardInner() {
  const router = useRouter();
  const params = useSearchParams();
  const preselectedBedId = params.get("bedId") || "";

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingStage, setUploadingStage] = useState<string | null>(null);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  // Post-creation tracking so failed uploads can be retried cleanly without duplicate tenancy creation
  const [createdIds, setCreatedIds] = useState<{
    tenantId: string;
    tenancyId: string;
  } | null>(null);

  const [beds, setBeds] = useState<
    Array<{ id: string; code: string; roomName: string; rawBedStatus: string }>
  >([]);
  const [policy, setPolicy] = useState<{
    versionNumber: number;
    monthlyRentPaise: number;
    securityDepositPaise: number;
    cleaningChargePaise: number;
    minimumStayMonths: number;
    mandatoryDocuments?: string[];
    maxUploadBytes?: number;
    termsText: string;
  } | null>(null);

  // Validation State
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);

  // Step 1: Personal
  const [fullLegalName, setFullLegalName] = useState("");
  const [preferredName, setPreferredName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [altMobileNumber, setAltMobileNumber] = useState("");
  const [email, setEmail] = useState("");
  const [permanentAddress, setPermanentAddress] = useState("");
  const [hometown, setHometown] = useState("");
  const [city, setCity] = useState("");
  const [stateName] = useState("Maharashtra");
  const [pinCode, setPinCode] = useState("");
  const [occupation, setOccupation] = useState("Software / Corporate Employee");
  const [consentGiven, setConsentGiven] = useState(true);

  // Step 2: Employment & Contacts
  const [companyName, setCompanyName] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [designation, setDesignation] = useState("");
  const [officeAddress, setOfficeAddress] = useState("");
  const [parentName, setParentName] = useState("");
  const [parentRel, setParentRel] = useState("Father");
  const [parentPhone, setParentPhone] = useState("");
  const [refName, setRefName] = useState("");
  const [refRel, setRefRel] = useState("Colleague / Friend");
  const [refPhone, setRefPhone] = useState("");
  const [emergencyTarget, setEmergencyTarget] = useState<"PARENT" | "LOCAL_REFERENCE">(
    "PARENT"
  );

  // Step 3 & 4: Cot & Joining / Terms
  const [bedId, setBedId] = useState(preselectedBedId);
  const [joiningDate, setJoiningDate] = useState(todayIST());
  const [termsAcknowledged, setTermsAcknowledged] = useState(false);
  const [termsAckMethod, setTermsAckMethod] = useState(
    "In-person / WhatsApp confirmation"
  );

  // Step 5: Documents (stored in memory only, never localStorage/sessionStorage!)
  const [docItems, setDocItems] = useState<ManagedDocumentItem[]>([]);
  const [maskedAadhaarLast4, setMaskedAadhaarLast4] = useState("");

  // Step 6: Initial Payment
  const [depositRupees, setDepositRupees] = useState("5000");
  const [rentRupees, setRentRupees] = useState("2000");
  const [paymentMethod, setPaymentMethod] = useState<
    "UPI" | "CASH" | "BANK_TRANSFER" | "OTHER"
  >("UPI");
  const [paymentDate, setPaymentDate] = useState(todayIST());
  const [paymentRef, setPaymentRef] = useState("");

  const hasUnsavedWork = Boolean(
    !createdIds &&
      (fullLegalName.trim() ||
        mobileNumber.trim() ||
        permanentAddress.trim() ||
        docItems.length > 0)
  );
  useUnsavedChangesWarning(hasUnsavedWork);

  useEffect(() => {
    Promise.all([
      fetch("/api/rooms").then((r) => r.json()),
      fetch("/api/settings").then((r) => r.json()),
    ])
      .then(([roomsData, settingsData]) => {
        const available = (roomsData.beds || []).filter(
          (b: { rawBedStatus: string }) =>
            b.rawBedStatus === "VACANT" || b.rawBedStatus === "RESERVED"
        );
        setBeds(available);
        if (preselectedBedId) {
          setBedId(preselectedBedId);
        } else if (available[0]) {
          setBedId(available[0].id);
        }
        if (settingsData.currentPolicy) {
          setPolicy(settingsData.currentPolicy);
          setDepositRupees(
            String(settingsData.currentPolicy.securityDepositPaise / 100)
          );
          setRentRupees(String(settingsData.currentPolicy.monthlyRentPaise / 100));
        }
      })
      .catch(() =>
        notify.error(
          "Could not load onboarding setup",
          "Check your connection and reload the page."
        )
      );
  }, [preselectedBedId]);

  const mandatoryCats = useMemo(
    () =>
      new Set(
        policy?.mandatoryDocuments ?? ["PHOTOGRAPH", "MASKED_AADHAAR", "COMPANY_ID"]
      ),
    [policy]
  );

  const docCompleteness = useMemo(() => {
    const readyCats = new Set(
      docItems
        .filter((d) => d.status === "READY" || d.status === "UPLOADED")
        .map((d) => d.category)
    );
    const reqList = DOC_SLOTS.filter((s) => mandatoryCats.has(s.category));
    const reqSelected = reqList.filter((s) => readyCats.has(s.category)).length;
    const optSelected = DOC_SLOTS.filter(
      (s) => !mandatoryCats.has(s.category) && readyCats.has(s.category)
    ).length;
    return {
      requiredTotal: reqList.length,
      requiredDone: reqSelected,
      optionalDone: optSelected,
      percent:
        reqList.length > 0 ? Math.round((reqSelected / reqList.length) * 100) : 100,
    };
  }, [docItems, mandatoryCats]);

  const parsedJoin = (() => {
    try {
      return parseLocalDate(joiningDate);
    } catch {
      return null;
    }
  })();

  const firstCycle = parsedJoin ? getRentalCycle(joiningDate, parsedJoin.day, 0) : null;
  const minStayDate = parsedJoin
    ? getMinimumStayCompletionDate(joiningDate, policy?.minimumStayMonths ?? 6)
    : null;

  function validateStep(targetStep: number): boolean {
    const errs: Record<string, string> = {};

    if (targetStep === 1 || targetStep === 7) {
      if (fullLegalName.trim().length < 2) {
        errs["ob-name"] = "Enter the tenant's full legal name.";
      }
      if (!isValidIndianMobile(mobileNumber)) {
        errs["ob-mobile"] = "Enter a valid 10-digit Indian mobile number.";
      }
      if (!isValidOptionalEmail(email)) {
        errs["ob-email"] = "Enter a valid email address or leave it blank.";
      }
      if (permanentAddress.trim().length < 4) {
        errs["ob-addr"] = "Enter the tenant's permanent residential address.";
      }
      if (!consentGiven) {
        errs["ob-consent"] = "Confirm tenant data collection consent to proceed.";
      }
    }

    if ((targetStep === 2 || targetStep === 7) && parentPhone.trim()) {
      if (!isValidIndianMobile(parentPhone)) {
        errs["ob-pphone"] = "Enter a valid 10-digit parent/guardian mobile number.";
      }
    }

    if ((targetStep === 2 || targetStep === 7) && refPhone.trim()) {
      if (!isValidIndianMobile(refPhone)) {
        errs["ob-rphone"] = "Enter a valid 10-digit reference mobile number.";
      }
    }

    if (targetStep === 3 || targetStep === 7) {
      if (!bedId) {
        errs["ob-bed"] = "Select an available cot before continuing.";
      }
    }

    if (targetStep === 5 || targetStep === 7) {
      if (docItems.some((d) => d.status === "INVALID")) {
        errs["ob-docs"] = "Remove or replace invalid documents before uploading.";
      }
    }

    if (targetStep === 6 || targetStep === 7) {
      const dep = Number(depositRupees || "0");
      const rent = Number(rentRupees || "0");
      if (Number.isNaN(dep) || dep < 0) {
        errs["ob-dep-amt"] = "Enter a valid non-negative deposit amount.";
      }
      if (Number.isNaN(rent) || rent < 0) {
        errs["ob-rent-amt"] = "Enter a valid non-negative rent amount.";
      }
    }

    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) {
      const firstId = Object.keys(errs)[0]!;
      const el = document.getElementById(firstId);
      el?.focus();
      return false;
    }
    return true;
  }

  async function uploadQueuedDocuments(
    targetTenantId: string,
    targetTenancyId: string,
    onlyLocalIds?: string[]
  ): Promise<boolean> {
    const queue = docItems.filter(
      (d) =>
        d.file &&
        (d.status === "READY" || d.status === "FAILED") &&
        (!onlyLocalIds || onlyLocalIds.includes(d.localId))
    );
    if (queue.length === 0) return true;

    let allOk = true;
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i]!;
      setUploadingStage(`Uploading ${item.fileName} (${i + 1}/${queue.length})...`);
      setDocItems((prev) =>
        prev.map((p) =>
          p.localId === item.localId
            ? { ...p, status: "UPLOADING", progress: 5, error: undefined }
            : p
        )
      );

      const res = await xhrUploadTenantDocument({
        file: item.file!,
        tenantId: targetTenantId,
        tenancyId: targetTenancyId,
        category: item.category,
        maskedReference:
          item.category === "MASKED_AADHAAR" && maskedAadhaarLast4.length === 4
            ? maskedAadhaarLast4
            : undefined,
        onProgress: (pct) => {
          setDocItems((prev) =>
            prev.map((p) =>
              p.localId === item.localId ? { ...p, progress: pct } : p
            )
          );
        },
      });

      if (res.ok) {
        setDocItems((prev) =>
          prev.map((p) =>
            p.localId === item.localId
              ? {
                  ...p,
                  status: "UPLOADED",
                  progress: 100,
                  serverDocId: String(res.document.id || ""),
                }
              : p
          )
        );
      } else {
        allOk = false;
        setDocItems((prev) =>
          prev.map((p) =>
            p.localId === item.localId
              ? { ...p, status: "FAILED", progress: 0, error: res.error }
              : p
          )
        );
      }
    }
    setUploadingStage(null);
    return allOk;
  }

  async function submitOnboarding(isDraft: boolean) {
    if (!isDraft && !validateStep(7)) {
      notify.error("Please fix the validation errors before activating the tenancy.");
      return;
    }
    if (isDraft) {
      const errs: Record<string, string> = {};
      if (fullLegalName.trim().length < 2) errs["ob-name"] = "Enter the tenant's name to save a draft.";
      if (!isValidIndianMobile(mobileNumber)) errs["ob-mobile"] = "Enter a valid mobile number to save a draft.";
      if (permanentAddress.trim().length < 4) errs["ob-addr"] = "Enter a permanent address to save a draft.";
      setFieldErrors(errs);
      if (Object.keys(errs).length > 0) {
        setStep(1);
        return;
      }
    }

    setSubmitting(true);
    try {
      let targetIds = createdIds;

      if (!targetIds) {
        const contacts = [];
        if (parentName && parentPhone) {
          contacts.push({
            contactType: "PARENT" as const,
            fullName: parentName,
            relationship: parentRel || "Father",
            primaryPhone: parentPhone,
            isEmergencyContact: emergencyTarget === "PARENT",
          });
        }
        if (refName && refPhone) {
          contacts.push({
            contactType: "LOCAL_REFERENCE" as const,
            fullName: refName,
            relationship: refRel || "Reference",
            primaryPhone: refPhone,
            isEmergencyContact: emergencyTarget === "LOCAL_REFERENCE",
          });
        }

        const payload = {
          isDraft,
          fullLegalName,
          preferredName: preferredName || null,
          mobileNumber,
          altMobileNumber: altMobileNumber || null,
          email: email || null,
          permanentAddress,
          hometown: hometown || null,
          city: city || null,
          state: stateName || null,
          pinCode: pinCode || null,
          occupation: occupation || null,
          consentGiven,
          companyName: companyName || null,
          employeeId: employeeId || null,
          designation: designation || null,
          officeAddress: officeAddress || null,
          contacts,
          bedId: bedId || null,
          joiningDate,
          monthlyRentPaise: policy?.monthlyRentPaise ?? 200000,
          requiredDepositPaise: policy?.securityDepositPaise ?? 500000,
          initialDepositReceivedPaise: isDraft ? 0 : rupeesToPaise(depositRupees || "0"),
          initialRentReceivedPaise: isDraft ? 0 : rupeesToPaise(rentRupees || "0"),
          initialPaymentMethod: paymentMethod,
          initialPaymentDate: paymentDate,
          initialPaymentRef: paymentRef || null,
          termsAcknowledged,
          termsAckMethod,
          onboardingStep: step,
          idempotencyKey: isDraft ? undefined : idempotencyKey,
        };

        const res = await fetch("/api/tenants/onboarding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const parsed = await readApiResponse<{ tenantId: string; tenancyId: string }>(
          res,
          "Could not complete tenant onboarding. Your details have been preserved."
        );
        if (!parsed.ok) {
          if (parsed.error.fieldErrors) setFieldErrors(parsed.error.fieldErrors);
          notify.error(parsed.error.title, parsed.error.message);
          return;
        }
        targetIds = parsed.data;
        setCreatedIds(targetIds);
      }

      const docsOk = await uploadQueuedDocuments(targetIds.tenantId, targetIds.tenancyId);
      if (!docsOk) {
        notify.warning(
          "Tenant created, but some documents failed to upload",
          "Use Retry next to the failed documents on Step 5 or open the tenant profile."
        );
        setStep(5);
        return;
      }

      notify.success(
        isDraft ? "Onboarding draft saved" : "Tenant onboarded successfully",
        isDraft
          ? "Draft saved. Note: any local files not yet uploaded are discarded if you leave."
          : "Cot allocated, billing schedule initialized, and documents stored privately."
      );
      router.push(`/tenants/${targetIds.tenancyId}`);
    } catch (err) {
      const info = fromCaughtError(err);
      notify.error(info.title, info.message);
    } finally {
      setSubmitting(false);
      setUploadingStage(null);
    }
  }

  const fieldErrorList = Object.entries(fieldErrors).map(([field, message]) => ({
    field,
    label:
      field === "ob-name"
        ? "Full Legal Name"
        : field === "ob-mobile"
          ? "Mobile Number"
          : field === "ob-email"
            ? "Email"
            : field === "ob-addr"
              ? "Permanent Address"
              : field === "ob-bed"
                ? "Allocated Cot"
                : field === "ob-docs"
                  ? "Documents"
                  : field,
    message,
  }));

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        eyebrow="Guided Resident Setup"
        title="Tenant Onboarding"
        subtitle="Complete resident intake, cot allocation, rental policy acknowledgement, and private document uploads in 7 steps."
        actions={
          <>
            {hasUnsavedWork && (
              <button
                type="button"
                onClick={() => setCancelConfirmOpen(true)}
                className="glass-button-secondary inline-flex h-10 items-center px-3.5 text-xs font-medium"
              >
                Discard
              </button>
            )}
            <button
              type="button"
              disabled={submitting}
              onClick={() => submitOnboarding(true)}
              className="glass-button-secondary inline-flex h-10 items-center gap-1.5 px-3.5 text-xs font-medium disabled:opacity-40"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              Save Draft
            </button>
          </>
        }
      />

      {/* Responsive Progress Stepper */}
      <nav aria-label="Onboarding progress" className="glass-panel p-3">
        <div className="mb-2 flex items-center justify-between text-[11px] text-[var(--text-secondary)] sm:hidden">
          <span className="font-semibold text-[var(--text-primary)]">
            Step {step} of {STEPS.length}: {STEPS[step - 1]}
          </span>
          <span className="tabular-nums">{Math.round((step / STEPS.length) * 100)}%</span>
        </div>
        <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)] sm:hidden">
          <div
            className="h-full rounded-full bg-[#1F1A71] dark:bg-indigo-400 transition-all duration-200"
            style={{ width: `${(step / STEPS.length) * 100}%` }}
          />
        </div>
        <ol className="no-scrollbar hidden sm:flex items-center gap-1.5 overflow-x-auto">
          {STEPS.map((label, idx) => {
            const num = idx + 1;
            const active = num === step;
            const done = num < step;
            return (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => {
                    if (num > step && !validateStep(step)) return;
                    setStep(num);
                  }}
                  aria-current={active ? "step" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                    active
                      ? "glass-button-primary"
                      : done
                        ? "bg-[#08704F]/12 text-[#08704F] dark:text-emerald-300 border border-[#08704F]/25"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <span className="tabular-nums font-semibold">{num}.</span>
                  )}
                  <span>{label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {fieldErrorList.length > 0 && (
        <FormErrorSummary
          errors={fieldErrorList}
          onFocusField={(id) => document.getElementById(id)?.focus()}
        />
      )}

      <GlassCard elevated className="p-5 sm:p-7">
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="heading-section">1. Personal Information &amp; Consent</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ob-name" className="mb-1.5 block text-xs font-medium">
                  Full Legal Name <span className="text-[var(--danger-ink)]">*</span>
                </label>
                <input
                  id="ob-name"
                  value={fullLegalName}
                  aria-invalid={Boolean(fieldErrors["ob-name"])}
                  onChange={(e) => {
                    setFullLegalName(e.target.value);
                    if (fieldErrors["ob-name"]) setFieldErrors((p) => ({ ...p, "ob-name": "" }));
                  }}
                  className={`glass-input h-11 w-full px-3 text-sm ${
                    fieldErrors["ob-name"] ? "!border-[#B81D1D]" : ""
                  }`}
                />
                <InlineFieldError message={fieldErrors["ob-name"]} />
              </div>
              <div>
                <label htmlFor="ob-pref" className="mb-1.5 block text-xs font-medium">
                  Preferred Name <span className="text-[11px] text-[var(--text-secondary)]">(Optional)</span>
                </label>
                <input
                  id="ob-pref"
                  value={preferredName}
                  onChange={(e) => setPreferredName(e.target.value)}
                  className="glass-input h-11 w-full px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="ob-mobile" className="mb-1.5 block text-xs font-medium">
                  Mobile Number <span className="text-[var(--danger-ink)]">*</span>
                </label>
                <input
                  id="ob-mobile"
                  type="tel"
                  inputMode="numeric"
                  value={mobileNumber}
                  aria-invalid={Boolean(fieldErrors["ob-mobile"])}
                  onChange={(e) => {
                    setMobileNumber(e.target.value);
                    if (fieldErrors["ob-mobile"]) setFieldErrors((p) => ({ ...p, "ob-mobile": "" }));
                  }}
                  placeholder="98XXXXXXXX"
                  className={`glass-input h-11 w-full px-3 text-sm ${
                    fieldErrors["ob-mobile"] ? "!border-[#B81D1D]" : ""
                  }`}
                />
                <InlineFieldError message={fieldErrors["ob-mobile"]} />
              </div>
              <div>
                <label htmlFor="ob-alt" className="mb-1.5 block text-xs font-medium">
                  Alternative Mobile
                </label>
                <input
                  id="ob-alt"
                  type="tel"
                  inputMode="numeric"
                  value={altMobileNumber}
                  onChange={(e) => setAltMobileNumber(e.target.value)}
                  className="glass-input h-11 w-full px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="ob-email" className="mb-1.5 block text-xs font-medium">
                  Email Address
                </label>
                <input
                  id="ob-email"
                  type="email"
                  value={email}
                  aria-invalid={Boolean(fieldErrors["ob-email"])}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors["ob-email"]) setFieldErrors((p) => ({ ...p, "ob-email": "" }));
                  }}
                  className={`glass-input h-11 w-full px-3 text-sm ${
                    fieldErrors["ob-email"] ? "!border-[#B81D1D]" : ""
                  }`}
                />
                <InlineFieldError message={fieldErrors["ob-email"]} />
              </div>
              <div>
                <label htmlFor="ob-occ" className="mb-1.5 block text-xs font-medium">
                  Occupation
                </label>
                <input
                  id="ob-occ"
                  value={occupation}
                  onChange={(e) => setOccupation(e.target.value)}
                  className="glass-input h-11 w-full px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="ob-addr" className="mb-1.5 block text-xs font-medium">
                  Permanent Address <span className="text-[var(--danger-ink)]">*</span>
                </label>
                <textarea
                  id="ob-addr"
                  rows={2}
                  value={permanentAddress}
                  aria-invalid={Boolean(fieldErrors["ob-addr"])}
                  onChange={(e) => {
                    setPermanentAddress(e.target.value);
                    if (fieldErrors["ob-addr"]) setFieldErrors((p) => ({ ...p, "ob-addr": "" }));
                  }}
                  className={`glass-input w-full p-3 text-sm ${
                    fieldErrors["ob-addr"] ? "!border-[#B81D1D]" : ""
                  }`}
                />
                <InlineFieldError message={fieldErrors["ob-addr"]} />
              </div>
              <div>
                <label htmlFor="ob-hometown" className="mb-1.5 block text-xs font-medium">
                  Hometown / City
                </label>
                <input
                  id="ob-hometown"
                  value={hometown}
                  onChange={(e) => {
                    setHometown(e.target.value);
                    setCity(e.target.value);
                  }}
                  className="glass-input h-11 w-full px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="ob-pin" className="mb-1.5 block text-xs font-medium">
                  PIN Code
                </label>
                <input
                  id="ob-pin"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ""))}
                  className="glass-input h-11 w-full px-3 text-sm"
                />
              </div>
            </div>
            <div>
              <label id="ob-consent" className="flex items-start gap-2.5 pt-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={consentGiven}
                  onChange={(e) => setConsentGiven(e.target.checked)}
                  className="mt-0.5 h-4 w-4"
                />
                <span>
                  Tenant has consented to storing personal, employment, and masked verification details
                  solely for residential accommodation management.
                </span>
              </label>
              <InlineFieldError message={fieldErrors["ob-consent"]} />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <h2 className="heading-section">2. Employment &amp; Emergency Contacts</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ob-comp" className="mb-1.5 block text-xs font-medium">Company Name</label>
                <input id="ob-comp" value={companyName} onChange={(e) => setCompanyName(e.target.value)} className="glass-input h-11 w-full px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-empid" className="mb-1.5 block text-xs font-medium">Employee ID</label>
                <input id="ob-empid" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="glass-input h-11 w-full px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-desig" className="mb-1.5 block text-xs font-medium">Designation</label>
                <input id="ob-desig" value={designation} onChange={(e) => setDesignation(e.target.value)} className="glass-input h-11 w-full px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-office" className="mb-1.5 block text-xs font-medium">Office Address</label>
                <input id="ob-office" value={officeAddress} onChange={(e) => setOfficeAddress(e.target.value)} className="glass-input h-11 w-full px-3 text-sm" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-[var(--glass-border)] pt-4 sm:grid-cols-3">
              <div>
                <label htmlFor="ob-pname" className="mb-1.5 block text-xs font-medium">Parent / Guardian Name</label>
                <input id="ob-pname" value={parentName} onChange={(e) => setParentName(e.target.value)} className="glass-input h-11 w-full px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-prel" className="mb-1.5 block text-xs font-medium">Relationship</label>
                <input id="ob-prel" value={parentRel} onChange={(e) => setParentRel(e.target.value)} className="glass-input h-11 w-full px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-pphone" className="mb-1.5 block text-xs font-medium">Parent Phone</label>
                <input id="ob-pphone" type="tel" inputMode="numeric" value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} className="glass-input h-11 w-full px-3 text-sm" />
                <InlineFieldError message={fieldErrors["ob-pphone"]} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-[var(--glass-border)] pt-4 sm:grid-cols-3">
              <div>
                <label htmlFor="ob-rname" className="mb-1.5 block text-xs font-medium">Local Reference Name</label>
                <input id="ob-rname" value={refName} onChange={(e) => setRefName(e.target.value)} className="glass-input h-11 w-full px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-rrel" className="mb-1.5 block text-xs font-medium">Relationship</label>
                <input id="ob-rrel" value={refRel} onChange={(e) => setRefRel(e.target.value)} className="glass-input h-11 w-full px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-rphone" className="mb-1.5 block text-xs font-medium">Reference Phone</label>
                <input id="ob-rphone" type="tel" inputMode="numeric" value={refPhone} onChange={(e) => setRefPhone(e.target.value)} className="glass-input h-11 w-full px-3 text-sm" />
                <InlineFieldError message={fieldErrors["ob-rphone"]} />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="font-medium">Primary Emergency Contact:</span>
              <label className="inline-flex items-center gap-1.5">
                <input type="radio" name="emergency" checked={emergencyTarget === "PARENT"} onChange={() => setEmergencyTarget("PARENT")} />
                Parent / Guardian
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input type="radio" name="emergency" checked={emergencyTarget === "LOCAL_REFERENCE"} onChange={() => setEmergencyTarget("LOCAL_REFERENCE")} />
                Local Reference
              </label>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <h2 className="heading-section">3. Room &amp; Cot Allocation</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Choose an available cot below. Reserved cots can also be finalized directly.
            </p>
            {beds.length === 0 ? (
              <InlineBanner
                tone="danger"
                title="No vacant cots available"
                description="All 8 cots are currently occupied or under maintenance."
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {beds.map((b) => {
                  const selected = bedId === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setBedId(b.id);
                        setFieldErrors((p) => ({ ...p, "ob-bed": "" }));
                      }}
                      className={`rounded-2xl border p-4 text-left transition ${
                        selected
                          ? "border-[var(--accent-ink)] bg-[var(--accent-soft)] shadow-md"
                          : "border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] hover:border-[var(--accent-border)]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                          <BedDouble className="h-4 w-4" aria-hidden="true" />
                          {b.code}
                        </span>
                        <StatusBadge label={b.rawBedStatus} variant={statusToVariant(b.rawBedStatus)} />
                      </div>
                      <p className="mt-2 text-xs text-[var(--text-secondary)]">{b.roomName}</p>
                    </button>
                  );
                })}
              </div>
            )}
            <div>
              <label htmlFor="ob-bed" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Selected Cot Reference <span className="text-[var(--danger-ink)]">*</span>
              </label>
              <select
                id="ob-bed"
                value={bedId}
                onChange={(e) => setBedId(e.target.value)}
                className="glass-input h-10 max-w-xs w-full px-3 text-xs"
              >
                <option value="">— Select cot —</option>
                {beds.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.roomName} — {b.code} ({b.rawBedStatus})
                  </option>
                ))}
              </select>
              <InlineFieldError message={fieldErrors["ob-bed"]} />
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <h2 className="heading-section">4. Joining Date &amp; Rental Terms (Policy v{policy?.versionNumber ?? 1})</h2>
            <div className="max-w-xs">
              <label htmlFor="ob-join" className="mb-1.5 block text-xs font-medium">
                Joining Date <span className="text-[var(--danger-ink)]">*</span>
              </label>
              <input
                id="ob-join"
                type="date"
                value={joiningDate}
                onChange={(e) => {
                  setJoiningDate(e.target.value);
                  setPaymentDate(e.target.value);
                }}
                className="glass-input h-11 w-full px-3 text-sm"
              />
            </div>

            {firstCycle && minStayDate && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-4 text-xs">
                <div>
                  <p className="text-[var(--text-secondary)]">Monthly Rent</p>
                  <p className="mt-1 text-sm font-semibold">
                    <MoneyText paise={policy?.monthlyRentPaise ?? 200000} />
                  </p>
                </div>
                <div>
                  <p className="text-[var(--text-secondary)]">Required Security Deposit</p>
                  <p className="mt-1 text-sm font-semibold">
                    <MoneyText paise={policy?.securityDepositPaise ?? 500000} />
                  </p>
                </div>
                <div>
                  <p className="text-[var(--text-secondary)]">First Rental Period</p>
                  <p className="mt-1 text-sm font-semibold">
                    {formatIndianDate(firstCycle.startInclusive)} to{" "}
                    {formatIndianDate(firstCycle.endInclusiveDisplay)}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--text-secondary)]">First Rent Due Date</p>
                  <p className="mt-1 text-sm font-semibold">
                    {formatIndianDate(firstCycle.dueDate)}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--text-secondary)]">6-Month Lock-in Completion</p>
                  <p className="mt-1 text-sm font-semibold">
                    {formatIndianDate(minStayDate)}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--text-secondary)]">Checkout Cleaning Charge</p>
                  <p className="mt-1 text-sm font-semibold">
                    <MoneyText paise={policy?.cleaningChargePaise ?? 25000} /> (one-time)
                  </p>
                </div>
              </div>
            )}

            <pre className="whitespace-pre-wrap rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-4 text-xs leading-relaxed text-[var(--text-primary)] font-sans max-h-56 overflow-y-auto">
              {policy?.termsText}
            </pre>

            <div className="space-y-3">
              <label className="flex items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={termsAcknowledged}
                  onChange={(e) => setTermsAcknowledged(e.target.checked)}
                  className="mt-1 h-4 w-4"
                />
                <span>
                  Tenant has explicitly reviewed and acknowledged these rental terms &amp; conditions.
                </span>
              </label>
              <div className="max-w-md">
                <label htmlFor="ob-ack-method" className="mb-1.5 block text-xs font-medium">
                  Acknowledgement Method
                </label>
                <input
                  id="ob-ack-method"
                  value={termsAckMethod}
                  onChange={(e) => setTermsAckMethod(e.target.value)}
                  className="glass-input h-10 w-full px-3 text-sm"
                />
              </div>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="heading-section">5. Documents &amp; Verification</h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Preview images and PDFs locally right away. Documents upload to private storage when you confirm onboarding.
                </p>
              </div>
              <div className="glass-panel px-3.5 py-2 text-xs min-w-[210px]">
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span>Document Completeness</span>
                  <span className="tabular-nums text-[var(--accent-ink)]">
                    {docCompleteness.requiredDone}/{docCompleteness.requiredTotal} required
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                  <div
                    className="h-full rounded-full bg-[#08704F] dark:bg-emerald-400 transition-all duration-300"
                    style={{ width: `${docCompleteness.percent}%` }}
                  />
                </div>
                <p className="mt-1 text-[10px] text-[var(--text-secondary)]">
                  {docCompleteness.optionalDone} optional document category attached
                </p>
              </div>
            </div>

            <InlineBanner
              tone="info"
              title="Privacy & Local Preview Notice"
              description="Prefer masked Aadhaar (store only last 4 digits if reference needed). Sensitive files are kept strictly in browser memory until submitted — refreshing the page clears unsaved local file selections."
            />

            <div className="max-w-xs">
              <label htmlFor="ob-aadhaar4" className="mb-1.5 flex items-center gap-1.5 text-xs font-medium">
                <Lock className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
                Masked ID Last 4 Digits (Optional)
              </label>
              <input
                id="ob-aadhaar4"
                maxLength={4}
                inputMode="numeric"
                value={maskedAadhaarLast4}
                onChange={(e) => setMaskedAadhaarLast4(e.target.value.replace(/\D/g, ""))}
                placeholder="e.g. 1234"
                className="glass-input h-10 w-full px-3 text-sm tabular-nums"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {DOC_SLOTS.map((slot) => {
                const slotItems = docItems.filter((d) => d.category === slot.category);
                return (
                  <DocumentUploadZone
                    key={slot.category}
                    title={slot.title}
                    description={slot.description}
                    required={mandatoryCats.has(slot.category)}
                    imagesOnly={slot.imagesOnly}
                    multiple={slot.multiple}
                    cameraFacing={slot.cameraFacing}
                    maxBytes={policy?.maxUploadBytes}
                    items={slotItems}
                    onFilesValidated={(newItems) => {
                      const tagged = newItems.map((ni) => ({ ...ni, category: slot.category }));
                      setDocItems((prev) =>
                        slot.multiple
                          ? [...prev, ...tagged]
                          : [...prev.filter((p) => p.category !== slot.category), ...tagged]
                      );
                    }}
                    onReplaceItem={(oldId, replacement) => {
                      const tagged = { ...replacement, category: slot.category };
                      setDocItems((prev) =>
                        prev.map((p) => (p.localId === oldId ? tagged : p))
                      );
                    }}
                    onRemoveItem={(localId) => {
                      setDocItems((prev) => prev.filter((p) => p.localId !== localId));
                    }}
                    onRetryItem={
                      createdIds
                        ? (localId) => {
                            void uploadQueuedDocuments(
                              createdIds.tenantId,
                              createdIds.tenancyId,
                              [localId]
                            );
                          }
                        : undefined
                    }
                  />
                );
              })}
            </div>
            <InlineFieldError message={fieldErrors["ob-docs"]} />
          </div>
        )}

        {step === 6 && (
          <div className="space-y-4">
            <h2 className="heading-section">6. Initial Payments (Partial Allowed)</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Record actual security deposit and first-month rent collected today. Partial payments remain accurately tracked without marking pending balances paid.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ob-dep-amt" className="mb-1.5 block text-xs font-medium">
                  Security Deposit Received (₹)
                </label>
                <input
                  id="ob-dep-amt"
                  inputMode="decimal"
                  value={depositRupees}
                  onChange={(e) => setDepositRupees(e.target.value)}
                  className="glass-input h-11 w-full px-3 text-sm tabular-nums"
                />
                <InlineFieldError message={fieldErrors["ob-dep-amt"]} />
              </div>
              <div>
                <label htmlFor="ob-rent-amt" className="mb-1.5 block text-xs font-medium">
                  First Month Rent Received (₹)
                </label>
                <input
                  id="ob-rent-amt"
                  inputMode="decimal"
                  value={rentRupees}
                  onChange={(e) => setRentRupees(e.target.value)}
                  className="glass-input h-11 w-full px-3 text-sm tabular-nums"
                />
                <InlineFieldError message={fieldErrors["ob-rent-amt"]} />
              </div>
              <div>
                <label htmlFor="ob-pmethod" className="mb-1.5 block text-xs font-medium">
                  Payment Method
                </label>
                <select
                  id="ob-pmethod"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                  className="glass-input h-11 w-full px-3 text-sm"
                >
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="ob-pdate" className="mb-1.5 block text-xs font-medium">
                  Payment Date
                </label>
                <input
                  id="ob-pdate"
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="glass-input h-11 w-full px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="ob-pref-num" className="mb-1.5 block text-xs font-medium">
                  Transaction Reference / UTR
                </label>
                <input
                  id="ob-pref-num"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  className="glass-input h-11 w-full px-3 text-sm"
                />
              </div>
            </div>
          </div>
        )}

        {step === 7 && (
          <div className="space-y-4">
            <h2 className="heading-section">7. Review &amp; Confirm Onboarding</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] p-5 text-xs">
              <div>
                <p className="text-[var(--text-secondary)]">Tenant Name</p>
                <p className="mt-0.5 text-sm font-semibold">{fullLegalName || "—"}</p>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">Mobile &amp; Company</p>
                <p className="mt-0.5 text-sm font-semibold">
                  {mobileNumber || "—"} {companyName ? `· ${companyName}` : ""}
                </p>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">Allocated Cot</p>
                <p className="mt-0.5 text-sm font-semibold">
                  {beds.find((b) => b.id === bedId)?.code ?? "Not selected"}
                </p>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">Joining Date</p>
                <p className="mt-0.5 text-sm font-semibold">{formatIndianDate(joiningDate)}</p>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">Initial Deposit / Rent Received</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums">
                  ₹{depositRupees || "0"} deposit · ₹{rentRupees || "0"} rent ({paymentMethod})
                </p>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">Documents Queued / Terms</p>
                <p className="mt-0.5 text-sm font-semibold">
                  {docItems.filter((d) => d.status !== "INVALID").length} document(s) ({docCompleteness.requiredDone}/{docCompleteness.requiredTotal} required) · Terms{" "}
                  {termsAcknowledged ? "Acknowledged" : "Pending"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--success-ink)]" aria-hidden="true" />
              <span>
                Creating a tenancy checks cot availability transactionally and uploads selected documents privately with magic-byte validation.
              </span>
            </div>
          </div>
        )}

        {/* Sticky Wizard Footer */}
        <div className="sticky bottom-2 z-20 mt-8 flex items-center justify-between rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-card)]/95 px-4 py-3 backdrop-blur-xl shadow-lg">
          <button
            type="button"
            disabled={step === 1 || submitting}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="glass-button-secondary inline-flex h-10 items-center gap-1 px-4 text-xs font-medium disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Previous
          </button>

          <span className="hidden sm:inline text-xs font-medium text-[var(--text-secondary)]">
            {uploadingStage || `Step ${step} of ${STEPS.length}`}
          </span>

          {step < 7 ? (
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                if (validateStep(step)) {
                  setStep((s) => Math.min(7, s + 1));
                }
              }}
              className="glass-button-primary inline-flex h-10 items-center gap-1 px-4 text-xs font-semibold"
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => submitOnboarding(false)}
              className="glass-button-primary h-10 px-5 text-xs font-semibold disabled:opacity-50"
            >
              {uploadingStage
                ? uploadingStage
                : submitting
                  ? "Saving tenant..."
                  : createdIds
                    ? "Retry Pending Uploads"
                    : "Confirm & Activate Tenancy"}
            </button>
          )}
        </div>
      </GlassCard>

      <ConfirmDialog
        open={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        onConfirm={() => {
          setCancelConfirmOpen(false);
          router.push("/tenants");
        }}
        title="Discard Onboarding Progress?"
        message="Entered personal details and locally selected document previews have not been saved yet."
        consequences={[
          "Any selected local documents will be cleared from browser memory.",
          "No tenant record or cot allocation will be created.",
        ]}
        confirmLabel="Discard Changes"
        destructive
      />
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-[var(--text-secondary)]">
          Loading onboarding wizard...
        </div>
      }
    >
      <OnboardingWizardInner />
    </Suspense>
  );
}
