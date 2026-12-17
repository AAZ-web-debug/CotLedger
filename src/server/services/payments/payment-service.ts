import crypto from "node:crypto";
import { Prisma, PrismaClient, PaymentCategory, PaymentMethod } from "@prisma/client";
import {
  AuthContextUser,
  assertOwner,
  assertPermission,
  PERMISSIONS,
} from "@/server/authorization/permissions";
import { localDateToUtcDate, LocalDateString, todayIST } from "@/lib/dates/calendar";
import { recordAuditLog } from "../audit/logger";
import { recomputeChargeStatusesForTenancy } from "../billing/billing-service";

export interface RecordPaymentInput {
  tenancyId: string;
  paymentCategory: PaymentCategory;
  amountPaise: number;
  paymentDate: LocalDateString;
  paymentMethod: PaymentMethod;
  transactionRef?: string | null;
  proofDocId?: string | null;
  notes?: string | null;
  idempotencyKey?: string;
  allocations?: Array<{ chargeId: string; amountPaise: number }>;
  allocateToDepositPaise?: number;
  unappliedCreditPaise?: number;
}

async function generateReceiptNumber(tx: Prisma.TransactionClient): Promise<string> {
  const year = todayIST().slice(0, 4);
  const count = await tx.receipt.count();
  const seq = String(count + 1).padStart(5, "0");
  const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `RCP-${year}-${seq}-${suffix}`;
}

export async function recordPayment(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: RecordPaymentInput
) {
  assertPermission(actor, PERMISSIONS.RECORD_PAYMENT);

  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error("Payment amount must be a positive integer in paise");
  }

  return prisma.$transaction(async (tx) => {
    // Idempotency protection against double submission
    if (input.idempotencyKey) {
      const existingPayment = await tx.payment.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { allocations: true, receipts: true, depositTxns: true },
      });
      if (existingPayment) {
        return { payment: existingPayment, duplicateDetected: true };
      }
    }

    const tenancy = await tx.tenancy.findUniqueOrThrow({
      where: { id: input.tenancyId },
      include: { tenant: true },
    });

    if (tenancy.propertyId !== actor.propertyId) {
      throw new Error("Cross-property payment access is forbidden");
    }

    // Load all non-reversed charges and current allocations for this tenancy
    const charges = await tx.billingCharge.findMany({
      where: { tenancyId: tenancy.id, isReversed: false },
      include: {
        allocations: { where: { isReversed: false } },
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
    });

    const chargeMap = new Map(
      charges.map((c) => {
        const alreadyAllocated = c.allocations.reduce((s, a) => s + a.amountPaise, 0);
        const outstanding = Math.max(0, c.adjustedAmountPaise - alreadyAllocated);
        return [c.id, { charge: c, outstanding }];
      })
    );

    let plannedAllocations: Array<{ chargeId: string; amountPaise: number }> = [];
    let depositAmountPaise = input.allocateToDepositPaise ?? 0;
    let creditAmountPaise = input.unappliedCreditPaise ?? 0;

    if (input.allocations && input.allocations.length > 0) {
      // Validate manual allocation breakdown strictly
      let sum = depositAmountPaise + creditAmountPaise;
      const seenCharges = new Set<string>();
      for (const alloc of input.allocations) {
        if (seenCharges.has(alloc.chargeId)) {
          throw new Error("Duplicate chargeId in payment allocations");
        }
        seenCharges.add(alloc.chargeId);
        const target = chargeMap.get(alloc.chargeId);
        if (!target) {
          throw new Error(`Charge ${alloc.chargeId} does not belong to this tenancy or is reversed`);
        }
        if (alloc.amountPaise > target.outstanding) {
          throw new Error(
            `Allocation (${alloc.amountPaise}) exceeds outstanding balance (${target.outstanding}) on charge ${target.charge.description}`
          );
        }
        sum += alloc.amountPaise;
      }
      if (sum !== input.amountPaise) {
        throw new Error(
          `Allocated total (${sum}) must exactly equal received payment amount (${input.amountPaise})`
        );
      }
      plannedAllocations = input.allocations;
    } else if (input.paymentCategory === "SECURITY_DEPOSIT") {
      depositAmountPaise = input.amountPaise;
    } else if (input.paymentCategory === "ADVANCE_CREDIT") {
      creditAmountPaise = input.amountPaise;
    } else {
      // Automatic oldest-first allocation within category (or across all charges for COMBINED)
      let remaining = input.amountPaise - depositAmountPaise;
      if (remaining < 0) {
        throw new Error("Deposit allocation exceeds total payment amount");
      }

      const eligibleTypes = new Set<string>(
        input.paymentCategory === "RENT"
          ? ["RENT", "OPENING_RENT_ARREAR"]
          : input.paymentCategory === "ELECTRICITY"
            ? ["ELECTRICITY", "OPENING_ELECTRICITY_ARREAR"]
            : input.paymentCategory === "OTHER_CHARGES"
              ? ["CLEANING", "DAMAGE", "OTHER"]
              : ["RENT", "OPENING_RENT_ARREAR", "ELECTRICITY", "OPENING_ELECTRICITY_ARREAR", "CLEANING", "DAMAGE", "OTHER"]
      );

      for (const c of charges) {
        if (remaining <= 0) break;
        if (!eligibleTypes.has(c.chargeType)) continue;
        const info = chargeMap.get(c.id)!;
        if (info.outstanding <= 0) continue;
        const apply = Math.min(remaining, info.outstanding);
        plannedAllocations.push({ chargeId: c.id, amountPaise: apply });
        remaining -= apply;
      }

      creditAmountPaise += remaining;
    }

    const payment = await tx.payment.create({
      data: {
        propertyId: tenancy.propertyId,
        tenancyId: tenancy.id,
        paymentCategory: input.paymentCategory,
        amountPaise: input.amountPaise,
        paymentDate: localDateToUtcDate(input.paymentDate),
        paymentMethod: input.paymentMethod,
        transactionRef: input.transactionRef ?? null,
        proofDocId: input.proofDocId ?? null,
        notes: input.notes ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        recordedById: actor.id,
      },
    });

    for (const alloc of plannedAllocations) {
      await tx.paymentAllocation.create({
        data: {
          paymentId: payment.id,
          chargeId: alloc.chargeId,
          amountPaise: alloc.amountPaise,
        },
      });
    }

    if (depositAmountPaise > 0) {
      await tx.depositTransaction.create({
        data: {
          propertyId: tenancy.propertyId,
          tenancyId: tenancy.id,
          paymentId: payment.id,
          txnType: "COLLECTION",
          amountPaise: depositAmountPaise,
          paymentMethod: input.paymentMethod,
          transactionRef: input.transactionRef ?? null,
          txnDate: localDateToUtcDate(input.paymentDate),
          reason: "Security deposit collection",
          recordedById: actor.id,
        },
      });

      await tx.onboardingChecklist.updateMany({
        where: { tenancyId: tenancy.id },
        data: { depositRecorded: true },
      });
    }

    if (creditAmountPaise > 0) {
      await tx.creditLedgerEntry.create({
        data: {
          tenancyId: tenancy.id,
          sourcePaymentId: payment.id,
          entryType: "ADVANCE_CREATED",
          amountPaise: creditAmountPaise,
          notes: input.notes || "Unapplied advance payment credit",
          createdById: actor.id,
        },
      });
    }

    if (
      plannedAllocations.some((a) => {
        const ch = chargeMap.get(a.chargeId)?.charge;
        return ch?.chargeType === "RENT" && ch.cycleIndex === 0;
      })
    ) {
      await tx.onboardingChecklist.updateMany({
        where: { tenancyId: tenancy.id },
        data: { firstRentRecorded: true },
      });
    }

    const receiptNumber = await generateReceiptNumber(tx);
    const receipt = await tx.receipt.create({
      data: {
        propertyId: tenancy.propertyId,
        receiptNumber,
        receiptType:
          input.paymentCategory === "SECURITY_DEPOSIT" && plannedAllocations.length === 0
            ? "SECURITY_DEPOSIT"
            : "PAYMENT",
        paymentId: payment.id,
        tenancyId: tenancy.id,
        amountPaise: input.amountPaise,
        generatedById: actor.id,
      },
    });

    await recomputeChargeStatusesForTenancy(tx, tenancy.id);

    await recordAuditLog(tx, {
      propertyId: tenancy.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "PAYMENT_RECORDED",
      entityType: "Payment",
      entityId: payment.id,
      newValues: {
        tenancyId: tenancy.id,
        amountPaise: input.amountPaise,
        paymentCategory: input.paymentCategory,
        paymentMethod: input.paymentMethod,
        allocations: plannedAllocations,
        depositAmountPaise,
        creditAmountPaise,
        receiptNumber,
      },
    });

    return {
      payment,
      receipt,
      allocations: plannedAllocations,
      depositAmountPaise,
      creditAmountPaise,
      duplicateDetected: false,
    };
  });
}

export async function reversePayment(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: { paymentId: string; reason: string }
) {
  assertOwner(actor);

  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: input.paymentId },
      include: {
        allocations: true,
        depositTxns: true,
        creditEntries: true,
        receipts: true,
      },
    });

    if (payment.propertyId !== actor.propertyId) {
      throw new Error("Cross-property access forbidden");
    }

    if (payment.isReversed) {
      throw new Error("This payment has already been reversed");
    }

    await tx.payment.update({
      where: { id: payment.id },
      data: {
        isReversed: true,
        reversedAt: new Date(),
        reversedById: actor.id,
        reversalReason: input.reason,
      },
    });

    await tx.paymentAllocation.updateMany({
      where: { paymentId: payment.id },
      data: { isReversed: true },
    });

    await tx.depositTransaction.updateMany({
      where: { paymentId: payment.id },
      data: { isReversed: true },
    });

    // Reverse any advance credit created by this payment
    const createdCredits = payment.creditEntries.filter(
      (c) => c.entryType === "ADVANCE_CREATED"
    );
    for (const cr of createdCredits) {
      await tx.creditLedgerEntry.create({
        data: {
          tenancyId: payment.tenancyId,
          sourcePaymentId: payment.id,
          entryType: "CREDIT_REVERSED",
          amountPaise: -cr.amountPaise,
          notes: `Reversal of payment ${payment.id}: ${input.reason}`,
          createdById: actor.id,
        },
      });
    }

    await tx.receipt.updateMany({
      where: { paymentId: payment.id },
      data: {
        isReversed: true,
        reversedReason: input.reason,
      },
    });

    await recomputeChargeStatusesForTenancy(tx, payment.tenancyId);

    await recordAuditLog(tx, {
      propertyId: payment.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "PAYMENT_REVERSED",
      entityType: "Payment",
      entityId: payment.id,
      previousValues: { amountPaise: payment.amountPaise, isReversed: false },
      newValues: { isReversed: true },
      reason: input.reason,
    });

    return { reversed: true, paymentId: payment.id };
  });
}

/**
 * Applies an existing unapplied advance credit to an open charge inside a transaction.
 */
export async function applyAdvanceCreditToCharge(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: { tenancyId: string; chargeId: string; amountPaise: number; notes?: string }
) {
  assertPermission(actor, PERMISSIONS.RECORD_PAYMENT);

  return prisma.$transaction(async (tx) => {
    const tenancy = await tx.tenancy.findUniqueOrThrow({
      where: { id: input.tenancyId },
    });
    if (tenancy.propertyId !== actor.propertyId) {
      throw new Error("Cross-property access forbidden");
    }

    const creditRows = await tx.creditLedgerEntry.findMany({
      where: { tenancyId: tenancy.id },
    });
    const availableCredit = creditRows.reduce((s, r) => s + r.amountPaise, 0);
    if (input.amountPaise > availableCredit) {
      throw new Error(
        `Requested credit (${input.amountPaise}) exceeds available credit (${availableCredit})`
      );
    }

    const charge = await tx.billingCharge.findUniqueOrThrow({
      where: { id: input.chargeId },
      include: { allocations: { where: { isReversed: false } } },
    });
    if (charge.tenancyId !== tenancy.id || charge.isReversed) {
      throw new Error("Invalid target charge for credit application");
    }

    const allocated = charge.allocations.reduce((s, a) => s + a.amountPaise, 0);
    const outstanding = Math.max(0, charge.adjustedAmountPaise - allocated);
    if (input.amountPaise > outstanding) {
      throw new Error(`Credit (${input.amountPaise}) exceeds charge outstanding (${outstanding})`);
    }

    // Create a synthetic zero-cash allocation via a $0 payment? No — keep Payment strictly positive!
    // Instead reduce adjustedAmountPaise by creating a ChargeAdjustment and recording CreditLedgerEntry
    // OR record credit application directly. Wait: let's check Section 13.5 & 13.7:
    // "The original charge remains ₹2,000... Store advance payments as unapplied credits until allocated to applicable rent charges."
    // Look! If a tenant previously paid ₹2,000 as an ADVANCE_CREDIT (Payment exists!), we can link a PaymentAllocation to the original advance Payment, OR adjust!
    // Even cleaner: find the unallocated source Payment(s) from ADVANCE_CREATED entries and create a PaymentAllocation against that Payment!
    const sourcePayments = await tx.payment.findMany({
      where: { tenancyId: tenancy.id, isReversed: false },
      include: { allocations: { where: { isReversed: false } }, depositTxns: { where: { isReversed: false } } },
      orderBy: { paymentDate: "asc" },
    });

    let remaining = input.amountPaise;
    for (const sp of sourcePayments) {
      if (remaining <= 0) break;
      const usedInCharges = sp.allocations.reduce((s, a) => s + a.amountPaise, 0);
      const usedInDeposits = sp.depositTxns.reduce((s, d) => s + d.amountPaise, 0);
      const unallocated = sp.amountPaise - usedInCharges - usedInDeposits;
      if (unallocated <= 0) continue;

      const apply = Math.min(remaining, unallocated);
      await tx.paymentAllocation.create({
        data: {
          paymentId: sp.id,
          chargeId: charge.id,
          amountPaise: apply,
        },
      });
      remaining -= apply;
    }

    await tx.creditLedgerEntry.create({
      data: {
        tenancyId: tenancy.id,
        appliedToChargeId: charge.id,
        entryType: "CREDIT_APPLIED",
        amountPaise: -input.amountPaise,
        notes: input.notes || `Applied to charge ${charge.description}`,
        createdById: actor.id,
      },
    });

    await recomputeChargeStatusesForTenancy(tx, tenancy.id);

    await recordAuditLog(tx, {
      propertyId: tenancy.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "ADVANCE_CREDIT_APPLIED",
      entityType: "BillingCharge",
      entityId: charge.id,
      newValues: { amountPaise: input.amountPaise, tenancyId: tenancy.id },
    });

    return { applied: input.amountPaise };
  });
}
