"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, ChevronLeft, ChevronRight, Save } from "lucide-react";
import { Card, MoneyText, PageHeader } from "@/components/ui/primitives";
import {
  formatIndianDate,
  getMinimumStayCompletionDate,
  getRentalCycle,
  parseLocalDate,
  todayIST,
} from "@/lib/dates/calendar";
import { rupeesToPaise } from "@/lib/money/paise";
import { toast } from "sonner";

const STEPS = [
  "Personal",
  "Employment & Contacts",
  "Documents",
  "Bed Allocation",
  "Rental Config",
  "Initial Payment",
  "Terms",
  "Review & Confirm",
];

function OnboardingWizardInner() {
  const router = useRouter();
  const params = useSearchParams();
  const preselectedBedId = params.get("bedId") || "";

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const [beds, setBeds] = useState<Array<{ id: string; code: string; roomName: string; rawBedStatus: string }>>([]);
  const [policy, setPolicy] = useState<{
    versionNumber: number;
    monthlyRentPaise: number;
    securityDepositPaise: number;
    cleaningChargePaise: number;
    minimumStayMonths: number;
    termsText: string;
  } | null>(null);

  // Step 1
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

  // Step 2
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
  const [emergencyTarget, setEmergencyTarget] = useState<"PARENT" | "LOCAL_REFERENCE">("PARENT");

  // Step 3 (files uploaded right after creation)
  const [pendingDocs, setPendingDocs] = useState<
    Array<{ category: string; file: File; maskedReference?: string }>
  >([]);

  // Step 4 & 5
  const [bedId, setBedId] = useState(preselectedBedId);
  const [joiningDate, setJoiningDate] = useState(todayIST());

  // Step 6
  const [depositRupees, setDepositRupees] = useState("5000");
  const [rentRupees, setRentRupees] = useState("2000");
  const [paymentMethod, setPaymentMethod] = useState<"UPI" | "CASH" | "BANK_TRANSFER" | "OTHER">("UPI");
  const [paymentDate, setPaymentDate] = useState(todayIST());
  const [paymentRef, setPaymentRef] = useState("");

  // Step 7
  const [termsAcknowledged, setTermsAcknowledged] = useState(false);
  const [termsAckMethod, setTermsAckMethod] = useState("In-person / WhatsApp confirmation");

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
          setDepositRupees(String(settingsData.currentPolicy.securityDepositPaise / 100));
          setRentRupees(String(settingsData.currentPolicy.monthlyRentPaise / 100));
        }
      })
      .catch(() => toast.error("Failed to load onboarding configuration"));
  }, [preselectedBedId]);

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

  async function submitOnboarding(isDraft: boolean) {
    setSubmitting(true);
    try {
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
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Onboarding failed");

      // Upload queued verification documents securely
      for (const item of pendingDocs) {
        const fd = new FormData();
        fd.append("file", item.file);
        fd.append("tenantId", json.tenantId);
        fd.append("tenancyId", json.tenancyId);
        fd.append("category", item.category);
        if (item.maskedReference) {
          fd.append("maskedReference", item.maskedReference);
        }
        await fetch("/api/documents", { method: "POST", body: fd });
      }

      toast.success(
        isDraft
          ? "Onboarding draft saved"
          : "Tenant onboarded and initial ledger initialized!"
      );
      router.push(`/tenants/${json.tenancyId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save onboarding");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tenant Onboarding"
        subtitle="Guided 8-step resident onboarding with cot allocation, initial payment, and policy acknowledgement"
        actions={
          <button
            type="button"
            disabled={submitting || !fullLegalName || !mobileNumber || !permanentAddress}
            onClick={() => submitOnboarding(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-elevated)] disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            Save Draft
          </button>
        }
      />

      {/* Step Indicator */}
      <nav aria-label="Onboarding progress" className="surface-card p-3 overflow-x-auto">
        <ol className="flex items-center gap-2 min-w-max">
          {STEPS.map((label, idx) => {
            const num = idx + 1;
            const active = num === step;
            const done = num < step;
            return (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => setStep(num)}
                  aria-current={active ? "step" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-blue-600 text-white"
                      : done
                        ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                        : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <span>{num}.</span>
                  )}
                  <span>{label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <Card className="p-5 sm:p-6">
        {step === 1 && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold">Step 1: Personal Details &amp; Consent</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ob-name" className="mb-1 block text-xs font-medium">Full Legal Name *</label>
                <input id="ob-name" required value={fullLegalName} onChange={(e) => setFullLegalName(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-pref" className="mb-1 block text-xs font-medium">Preferred Name</label>
                <input id="ob-pref" value={preferredName} onChange={(e) => setPreferredName(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-mobile" className="mb-1 block text-xs font-medium">Mobile Number *</label>
                <input id="ob-mobile" type="tel" inputMode="numeric" required value={mobileNumber} onChange={(e) => setMobileNumber(e.target.value)} placeholder="98XXXXXXXX" className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-alt" className="mb-1 block text-xs font-medium">Alternative Mobile</label>
                <input id="ob-alt" type="tel" inputMode="numeric" value={altMobileNumber} onChange={(e) => setAltMobileNumber(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-email" className="mb-1 block text-xs font-medium">Email Address</label>
                <input id="ob-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-occ" className="mb-1 block text-xs font-medium">Occupation</label>
                <input id="ob-occ" value={occupation} onChange={(e) => setOccupation(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="ob-addr" className="mb-1 block text-xs font-medium">Permanent Address *</label>
                <textarea id="ob-addr" required rows={2} value={permanentAddress} onChange={(e) => setPermanentAddress(e.target.value)} className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-hometown" className="mb-1 block text-xs font-medium">Hometown / City</label>
                <input id="ob-hometown" value={hometown} onChange={(e) => { setHometown(e.target.value); setCity(e.target.value); }} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-pin" className="mb-1 block text-xs font-medium">PIN Code</label>
                <input id="ob-pin" inputMode="numeric" maxLength={6} value={pinCode} onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ""))} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
            </div>
            <label className="flex items-start gap-2.5 pt-2 text-xs text-[var(--text-secondary)]">
              <input type="checkbox" checked={consentGiven} onChange={(e) => setConsentGiven(e.target.checked)} className="mt-0.5 h-4 w-4" />
              <span>Tenant has consented to storing personal, employment, and masked verification details solely for residential accommodation management.</span>
            </label>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <h2 className="text-base font-semibold">Step 2: Employment, Parent &amp; Local Reference</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ob-comp" className="mb-1 block text-xs font-medium">Company Name</label>
                <input id="ob-comp" value={companyName} onChange={(e) => setCompanyName(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-empid" className="mb-1 block text-xs font-medium">Employee ID</label>
                <input id="ob-empid" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-desig" className="mb-1 block text-xs font-medium">Designation</label>
                <input id="ob-desig" value={designation} onChange={(e) => setDesignation(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-office" className="mb-1 block text-xs font-medium">Office Address</label>
                <input id="ob-office" value={officeAddress} onChange={(e) => setOfficeAddress(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="ob-pname" className="mb-1 block text-xs font-medium">Parent / Guardian Name</label>
                <input id="ob-pname" value={parentName} onChange={(e) => setParentName(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-prel" className="mb-1 block text-xs font-medium">Relationship</label>
                <input id="ob-prel" value={parentRel} onChange={(e) => setParentRel(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-pphone" className="mb-1 block text-xs font-medium">Parent Phone</label>
                <input id="ob-pphone" type="tel" inputMode="numeric" value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="ob-rname" className="mb-1 block text-xs font-medium">Local Reference Name</label>
                <input id="ob-rname" value={refName} onChange={(e) => setRefName(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-rrel" className="mb-1 block text-xs font-medium">Relationship</label>
                <input id="ob-rrel" value={refRel} onChange={(e) => setRefRel(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div>
                <label htmlFor="ob-rphone" className="mb-1 block text-xs font-medium">Reference Phone</label>
                <input id="ob-rphone" type="tel" inputMode="numeric" value={refPhone} onChange={(e) => setRefPhone(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs">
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
            <h2 className="text-base font-semibold">Step 3: Verification Documents (Private Storage)</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Prefer masked Aadhaar (only last 4 digits stored if reference needed). Files are stored in private storage with magic-byte validation. You can also upload additional documents later from the tenant profile.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                { category: "PHOTOGRAPH", label: "Tenant Photograph" },
                { category: "MASKED_AADHAAR", label: "Masked Aadhaar / ID Proof" },
                { category: "COMPANY_ID", label: "Company ID Card" },
                { category: "BIODATA", label: "Biodata / Resume" },
              ].map((docType) => {
                const queued = pendingDocs.find((d) => d.category === docType.category);
                return (
                  <div
                    key={docType.category}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5"
                  >
                    <label className="block text-xs font-semibold mb-1.5">
                      {docType.label}
                    </label>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setPendingDocs((prev) => [
                          ...prev.filter((p) => p.category !== docType.category),
                          { category: docType.category, file: f },
                        ]);
                      }}
                      className="block w-full text-xs"
                    />
                    {queued && (
                      <p className="mt-1 text-[11px] text-emerald-600">
                        Queued: {queued.file.name}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold">Step 4: Cot Allocation</h2>
            <div className="max-w-md">
              <label htmlFor="ob-bed" className="mb-1 block text-xs font-medium">
                Select Available Cot *
              </label>
              <select
                id="ob-bed"
                value={bedId}
                onChange={(e) => setBedId(e.target.value)}
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm"
              >
                <option value="">— Select cot —</option>
                {beds.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.roomName} — {b.code} ({b.rawBedStatus})
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold">Step 5: Rental Configuration</h2>
            <div className="max-w-md">
              <label htmlFor="ob-join" className="mb-1 block text-xs font-medium">
                Joining Date *
              </label>
              <input
                id="ob-join"
                type="date"
                value={joiningDate}
                onChange={(e) => {
                  setJoiningDate(e.target.value);
                  setPaymentDate(e.target.value);
                }}
                className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm"
              />
            </div>

            {firstCycle && minStayDate && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 text-xs">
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
          </div>
        )}

        {step === 6 && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold">Step 6: Initial Payment (Optional / Partial Allowed)</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Enter actual deposit and rent received today. Partial payments are recorded accurately without falsely marking the full required balance as paid.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ob-dep-amt" className="mb-1 block text-xs font-medium">
                  Security Deposit Received (₹)
                </label>
                <input
                  id="ob-dep-amt"
                  inputMode="decimal"
                  value={depositRupees}
                  onChange={(e) => setDepositRupees(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="ob-rent-amt" className="mb-1 block text-xs font-medium">
                  First Month Rent Received (₹)
                </label>
                <input
                  id="ob-rent-amt"
                  inputMode="decimal"
                  value={rentRupees}
                  onChange={(e) => setRentRupees(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="ob-pmethod" className="mb-1 block text-xs font-medium">Payment Method</label>
                <select
                  id="ob-pmethod"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                  className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm"
                >
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="ob-pdate" className="mb-1 block text-xs font-medium">Payment Date</label>
                <input id="ob-pdate" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="ob-pref-num" className="mb-1 block text-xs font-medium">Transaction Reference / UTR</label>
                <input id="ob-pref-num" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm" />
              </div>
            </div>
          </div>
        )}

        {step === 7 && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold">
              Step 7: Rental Terms &amp; Policy Acknowledgement (Policy v{policy?.versionNumber ?? 1})
            </h2>
            <pre className="whitespace-pre-wrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 text-xs leading-relaxed text-[var(--text-primary)] font-sans">
              {policy?.termsText}
            </pre>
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
              <label htmlFor="ob-ack-method" className="mb-1 block text-xs font-medium">
                Acknowledgement Method
              </label>
              <input
                id="ob-ack-method"
                value={termsAckMethod}
                onChange={(e) => setTermsAckMethod(e.target.value)}
                className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm"
              />
            </div>
          </div>
        )}

        {step === 8 && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold">Step 8: Review &amp; Confirm Onboarding</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 text-xs">
              <div>
                <p className="text-[var(--text-secondary)]">Tenant Name</p>
                <p className="font-semibold text-sm">{fullLegalName || "—"}</p>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">Mobile &amp; Company</p>
                <p className="font-semibold text-sm">
                  {mobileNumber || "—"} {companyName ? `• ${companyName}` : ""}
                </p>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">Allocated Cot</p>
                <p className="font-semibold text-sm">
                  {beds.find((b) => b.id === bedId)?.code ?? "Not selected"}
                </p>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">Joining Date</p>
                <p className="font-semibold text-sm">{formatIndianDate(joiningDate)}</p>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">Initial Deposit / Rent Received</p>
                <p className="font-semibold text-sm">
                  ₹{depositRupees || "0"} deposit • ₹{rentRupees || "0"} rent ({paymentMethod})
                </p>
              </div>
              <div>
                <p className="text-[var(--text-secondary)]">Documents Queued / Terms</p>
                <p className="font-semibold text-sm">
                  {pendingDocs.length} document(s) • Terms{" "}
                  {termsAcknowledged ? "Acknowledged" : "Pending"}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Wizard Footer Navigation */}
        <div className="mt-6 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Previous
          </button>

          {step < 8 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(8, s + 1))}
              className="btn-primary inline-flex items-center gap-1 px-4 py-2 text-xs font-semibold"
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting || !fullLegalName || !mobileNumber || !permanentAddress || !bedId}
              onClick={() => submitOnboarding(false)}
              className="btn-primary px-5 py-2.5 text-xs font-semibold"
            >
              {submitting ? "Creating Tenancy..." : "Confirm & Activate Tenancy"}
            </button>
          )}
        </div>
      </Card>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[var(--text-secondary)]">Loading onboarding wizard...</div>}>
      <OnboardingWizardInner />
    </Suspense>
  );
}
