import { z } from "zod";
import { isValidLocalDate } from "@/lib/dates/calendar";

export const localDateSchema = z
  .string()
  .refine(isValidLocalDate, "Must be a valid YYYY-MM-DD date");

export const indianPhoneSchema = z
  .string()
  .trim()
  .regex(/^(\+91[\s-]?)?[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number");

export function normalizeIndianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

export const paisePositiveSchema = z
  .number()
  .int()
  .positive()
  .max(2_000_000_000);

export const paiseNonNegativeSchema = z
  .number()
  .int()
  .min(0)
  .max(2_000_000_000);

export const paymentMethodSchema = z.enum(["CASH", "UPI", "BANK_TRANSFER", "OTHER"]);
export const paymentCategorySchema = z.enum([
  "RENT",
  "ELECTRICITY",
  "SECURITY_DEPOSIT",
  "OTHER_CHARGES",
  "ADVANCE_CREDIT",
  "COMBINED",
]);

export const recordPaymentSchema = z.object({
  tenancyId: z.string().uuid(),
  paymentCategory: paymentCategorySchema,
  amountPaise: paisePositiveSchema,
  paymentDate: localDateSchema,
  paymentMethod: paymentMethodSchema,
  transactionRef: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  // Explicit allocation breakdown (if omitted, uses automatic oldest-first within category)
  allocations: z
    .array(
      z.object({
        chargeId: z.string().uuid(),
        amountPaise: paisePositiveSchema,
      })
    )
    .optional(),
  allocateToDepositPaise: paiseNonNegativeSchema.optional(),
  unappliedCreditPaise: paiseNonNegativeSchema.optional(),
});

export const reversePaymentSchema = z.object({
  paymentId: z.string().uuid(),
  reason: z.string().trim().min(5, "Reason must be at least 5 characters").max(500),
});

export const createElectricityBillSchema = z.object({
  billNumber: z.string().trim().max(80).optional().nullable(),
  periodStart: localDateSchema,
  periodEnd: localDateSchema,
  issueDate: localDateSchema,
  dueDate: localDateSchema,
  totalAmountPaise: paisePositiveSchema,
  meterReading: z.string().trim().max(60).optional().nullable(),
  unitsConsumed: z.number().int().min(0).max(100000).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  eligibleTenancyIds: z.array(z.string().uuid()).optional(),
  ownerAdjustmentReason: z.string().trim().max(300).optional().nullable(),
});

export const createNoticeSchema = z.object({
  tenancyId: z.string().uuid(),
  submissionDate: localDateSchema,
  expectedVacatingDate: localDateSchema,
  notes: z.string().trim().max(500).optional().nullable(),
});

export const settleCheckoutSchema = z.object({
  tenancyId: z.string().uuid(),
  actualVacatingDate: localDateSchema,
  lastChargeableDate: localDateSchema.optional(),
  provisionalElectricityPaise: paiseNonNegativeSchema.default(0),
  otherDeductions: z
    .array(
      z.object({
        label: z.string().trim().min(2).max(160),
        amountPaise: paisePositiveSchema,
        itemType: z.enum(["DAMAGE_DEDUCTION", "OTHER_CHARGE"]).default("OTHER_CHARGE"),
        notes: z.string().trim().max(300).optional().nullable(),
      })
    )
    .default([]),
  // Owner-only overrides
  earlyCheckoutApproved: z.boolean().default(false),
  earlyCheckoutReason: z.string().trim().max(500).optional().nullable(),
  waiveNoticeFullCycleRule: z.boolean().default(false),
  overriddenFinalRentPaise: paiseNonNegativeSchema.optional().nullable(),
  overriddenCleaningChargePaise: paiseNonNegativeSchema.optional().nullable(),
  overrideReason: z.string().trim().max(500).optional().nullable(),
  submitForApproval: z.boolean().default(false),
  finalizeNow: z.boolean().default(false),
});

export const recordSettlementRefundSchema = z.object({
  settlementId: z.string().uuid(),
  amountPaise: paisePositiveSchema,
  refundDate: localDateSchema,
  paymentMethod: paymentMethodSchema,
  transactionRef: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const createOnboardingSchema = z.object({
  tenancyId: z.string().uuid().optional(),
  isDraft: z.boolean().default(false),
  // Step 1: Personal
  fullLegalName: z.string().trim().min(2).max(120),
  preferredName: z.string().trim().max(80).optional().nullable(),
  dateOfBirth: localDateSchema.optional().nullable(),
  mobileNumber: indianPhoneSchema,
  altMobileNumber: indianPhoneSchema.optional().nullable().or(z.literal("")),
  email: z.string().trim().email().optional().nullable().or(z.literal("")),
  permanentAddress: z.string().trim().min(5).max(400),
  hometown: z.string().trim().max(100).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  state: z.string().trim().max(100).optional().nullable(),
  pinCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter a valid 6-digit PIN code")
    .optional()
    .nullable()
    .or(z.literal("")),
  occupation: z.string().trim().max(120).optional().nullable(),
  personalNotes: z.string().trim().max(1000).optional().nullable(),
  consentGiven: z.boolean().default(false),
  // Step 2: Employment & Contacts
  companyName: z.string().trim().max(160).optional().nullable(),
  employeeId: z.string().trim().max(80).optional().nullable(),
  designation: z.string().trim().max(120).optional().nullable(),
  officeAddress: z.string().trim().max(300).optional().nullable(),
  contacts: z
    .array(
      z.object({
        contactType: z.enum(["PARENT", "GUARDIAN", "LOCAL_REFERENCE"]),
        fullName: z.string().trim().min(2).max(120),
        relationship: z.string().trim().min(2).max(80),
        primaryPhone: indianPhoneSchema,
        secondaryPhone: indianPhoneSchema.optional().nullable().or(z.literal("")),
        address: z.string().trim().max(300).optional().nullable(),
        isEmergencyContact: z.boolean().default(false),
      })
    )
    .default([]),
  // Step 4 & 5: Bed & Rental Config
  bedId: z.string().uuid().optional().nullable(),
  joiningDate: localDateSchema,
  monthlyRentPaise: paisePositiveSchema.optional(),
  requiredDepositPaise: paiseNonNegativeSchema.optional(),
  // Step 6: Initial payment
  initialDepositReceivedPaise: paiseNonNegativeSchema.default(0),
  initialRentReceivedPaise: paiseNonNegativeSchema.default(0),
  initialPaymentMethod: paymentMethodSchema.default("UPI"),
  initialPaymentDate: localDateSchema.optional(),
  initialPaymentRef: z.string().trim().max(120).optional().nullable(),
  // Step 7: Terms
  termsAcknowledged: z.boolean().default(false),
  termsAckMethod: z.string().trim().max(100).optional().nullable(),
  onboardingStep: z.number().int().min(1).max(8).default(8),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const openingBalanceSchema = z.object({
  fullLegalName: z.string().trim().min(2).max(120),
  mobileNumber: indianPhoneSchema,
  permanentAddress: z.string().trim().min(5).max(400),
  bedId: z.string().uuid(),
  originalJoiningDate: localDateSchema,
  billingCommencementDate: localDateSchema,
  lastPaidCycleEndDate: localDateSchema.optional().nullable(),
  depositHeldPaise: paiseNonNegativeSchema.default(0),
  previousRentArrearsPaise: paiseNonNegativeSchema.default(0),
  previousElectricityArrearsPaise: paiseNonNegativeSchema.default(0),
  otherChargesPaise: paiseNonNegativeSchema.default(0),
  advanceCreditPaise: paiseNonNegativeSchema.default(0),
  notes: z.string().trim().max(500).optional().nullable(),
});
