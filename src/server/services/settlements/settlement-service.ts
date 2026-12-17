import crypto from "node:crypto";
import { Prisma, PrismaClient, PaymentMethod, SettlementStatus } from "@prisma/client";
import {
  AuthContextUser,
  assertOwner,
  assertPermission,
  PERMISSIONS,
} from "@/server/authorization/permissions";
import {
  calculateNoticeDates,
  findRentalCycleForDate,
  localDateToUtcDate,
  LocalDateString,
  todayIST,
  utcDateToLocalDate,
} from "@/lib/dates/calendar";
import { calculateFinalSettlement, SettlementCalculation } from "./calculator";
import { getTenancyDepositSummary } from "../deposits/deposit-service";
import { recordAuditLog } from "../audit/logger";
import { recomputeChargeStatusesForTenancy, runRentGenerationJob } from "../billing/billing-service";
import { resolveMonthlyRentForDate } from "../billing/cycle-calculator";

export async function submitTenantNotice(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: {
    tenancyId: string;
    submissionDate: LocalDateString;
    expectedVacatingDate: LocalDateString;
    evidenceDocId?: string | null;
    notes?: string | null;
  }
) {
  assertPermission(actor, PERMISSIONS.MANAGE_NOTICES);

  return prisma.$transaction(async (tx) => {
    const tenancy = await tx.tenancy.findUniqueOrThrow({
      where: { id: input.tenancyId },
      include: { policyVersion: true },
    });

    if (tenancy.propertyId !== actor.propertyId) {
      throw new Error("Cross-property access forbidden");
    }
    if (tenancy.status !== "ACTIVE" && tenancy.status !== "NOTICE_SERVING") {
      throw new Error("Notice can only be submitted for active tenancies");
    }

    const { fullyCompliantDate, earliestToleratedDate } = calculateNoticeDates(
      input.submissionDate,
      tenancy.policyVersion.noticePeriodMonths,
      tenancy.policyVersion.noticeToleranceDays
    );

    const status =
      input.expectedVacatingDate >= fullyCompliantDate
        ? "FULLY_COMPLIANT"
        : input.expectedVacatingDate >= earliestToleratedDate
          ? "WITHIN_TOLERANCE"
          : "INSUFFICIENT_NOTICE";

    // Withdraw any older active notice if submitting a revision
    await tx.notice.updateMany({
      where: {
        tenancyId: tenancy.id,
        status: { in: ["NOTICE_ACTIVE", "FULLY_COMPLIANT", "WITHIN_TOLERANCE", "INSUFFICIENT_NOTICE"] },
      },
      data: {
        status: "WITHDRAWN",
        withdrawnReason: "Superseded by revised notice",
        updatedById: actor.id,
      },
    });

    const notice = await tx.notice.create({
      data: {
        tenancyId: tenancy.id,
        submissionDate: localDateToUtcDate(input.submissionDate),
        expectedVacatingDate: localDateToUtcDate(input.expectedVacatingDate),
        fullyCompliantDate: localDateToUtcDate(fullyCompliantDate),
        earliestToleratedDate: localDateToUtcDate(earliestToleratedDate),
        status,
        evidenceDocId: input.evidenceDocId ?? null,
        notes: input.notes ?? null,
        createdById: actor.id,
      },
    });

    // Note: submitting notice does NOT release the bed!
    await tx.tenancy.update({
      where: { id: tenancy.id },
      data: {
        status: "NOTICE_SERVING",
        expectedVacatingDate: localDateToUtcDate(input.expectedVacatingDate),
      },
    });

    await recordAuditLog(tx, {
      propertyId: tenancy.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "NOTICE_SUBMITTED",
      entityType: "Notice",
      entityId: notice.id,
      newValues: {
        tenancyId: tenancy.id,
        submissionDate: input.submissionDate,
        expectedVacatingDate: input.expectedVacatingDate,
        fullyCompliantDate,
        earliestToleratedDate,
        status,
      },
    });

    return notice;
  });
}

export async function withdrawTenantNotice(
  prisma: PrismaClient,
  actor: AuthContextUser,
  noticeId: string,
  reason: string
) {
  assertPermission(actor, PERMISSIONS.MANAGE_NOTICES);

  return prisma.$transaction(async (tx) => {
    const notice = await tx.notice.findUniqueOrThrow({
      where: { id: noticeId },
      include: { tenancy: true },
    });

    if (notice.tenancy.propertyId !== actor.propertyId) {
      throw new Error("Cross-property access forbidden");
    }
    if (notice.status === "COMPLETED" || notice.status === "WITHDRAWN") {
      throw new Error(`Notice cannot be withdrawn from status ${notice.status}`);
    }

    const updated = await tx.notice.update({
      where: { id: notice.id },
      data: {
        status: "WITHDRAWN",
        withdrawnReason: reason,
        updatedById: actor.id,
      },
    });

    if (notice.tenancy.status === "NOTICE_SERVING") {
      await tx.tenancy.update({
        where: { id: notice.tenancyId },
        data: {
          status: "ACTIVE",
          expectedVacatingDate: null,
        },
      });
    }

    await recordAuditLog(tx, {
      propertyId: notice.tenancy.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "NOTICE_WITHDRAWN",
      entityType: "Notice",
      entityId: notice.id,
      reason,
    });

    return updated;
  });
}

export interface SettlementPreviewContext {
  tenancyId: string;
  tenantName: string;
  bedCode: string | null;
  joiningDate: LocalDateString;
  policyVersionNumber: number;
  calculation: SettlementCalculation;
  finalCycleChargeId: string | null;
  finalCycleOriginalAmountPaise: number;
  finalCyclePaidPaise: number;
  existingCleaningChargeId: string | null;
}

async function buildSettlementPreview(
  tx: Prisma.TransactionClient | PrismaClient,
  propertyId: string,
  input: {
    tenancyId: string;
    actualVacatingDate: LocalDateString;
    lastChargeableDate?: LocalDateString;
    provisionalElectricityPaise?: number;
    otherDeductionsPaise?: number;
    waiveNoticeFullCycleRule?: boolean;
    overriddenFinalRentPaise?: number | null;
    overriddenCleaningChargePaise?: number | null;
  }
): Promise<SettlementPreviewContext> {
  const tenancy = await tx.tenancy.findUniqueOrThrow({
    where: { id: input.tenancyId },
    include: {
      tenant: true,
      currentBed: true,
      policyVersion: true,
      rateHistory: { orderBy: { effectiveFrom: "asc" } },
      notices: {
        where: { status: { notIn: ["WITHDRAWN", "COMPLETED"] } },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      charges: {
        where: { isReversed: false },
        include: { allocations: { where: { isReversed: false } } },
      },
      creditEntries: true,
    },
  });

  if (tenancy.propertyId !== propertyId) {
    throw new Error("Cross-property access forbidden");
  }

  const joiningDate = utcDateToLocalDate(tenancy.joiningDate);
  const lastChargeableDate = input.lastChargeableDate ?? input.actualVacatingDate;
  const finalCycle = findRentalCycleForDate(
    joiningDate,
    tenancy.rentCycleAnchorDay,
    lastChargeableDate
  );

  const cycleMonthlyRentPaise = resolveMonthlyRentForDate(
    finalCycle.startInclusive,
    tenancy.monthlyRentPaise,
    tenancy.rateHistory.map((r) => ({
      effectiveFrom: utcDateToLocalDate(r.effectiveFrom),
      monthlyRentPaise: r.monthlyRentPaise,
    }))
  );

  const finalCycleCharge = tenancy.charges.find(
    (c) => c.chargeType === "RENT" && c.cycleIndex === finalCycle.cycleIndex
  );

  const finalCyclePaidPaise = finalCycleCharge
    ? finalCycleCharge.allocations.reduce((s, a) => s + a.amountPaise, 0)
    : 0;

  let previousRentArrearsPaise = 0;
  let pendingElectricityPaise = 0;
  let existingOtherUnpaidPaise = 0;
  let existingCleaningChargeId: string | null = null;

  for (const ch of tenancy.charges) {
    const paid = ch.allocations.reduce((s, a) => s + a.amountPaise, 0);
    const unpaid = Math.max(0, ch.adjustedAmountPaise - paid);

    if (ch.chargeType === "RENT") {
      if (ch.cycleIndex !== null && ch.cycleIndex < finalCycle.cycleIndex) {
        previousRentArrearsPaise += unpaid;
      }
    } else if (ch.chargeType === "OPENING_RENT_ARREAR") {
      previousRentArrearsPaise += unpaid;
    } else if (
      ch.chargeType === "ELECTRICITY" ||
      ch.chargeType === "OPENING_ELECTRICITY_ARREAR"
    ) {
      pendingElectricityPaise += unpaid;
    } else if (ch.chargeType === "CLEANING") {
      existingCleaningChargeId = ch.id;
      existingOtherUnpaidPaise += unpaid;
    } else {
      existingOtherUnpaidPaise += unpaid;
    }
  }

  const depositSummary = await getTenancyDepositSummary(
    tx,
    tenancy.id,
    tenancy.requiredDepositPaise
  );

  const availableAdvanceCreditsPaise = Math.max(
    0,
    tenancy.creditEntries.reduce((s, c) => s + c.amountPaise, 0)
  );

  const activeNotice = tenancy.notices[0] ?? null;

  const calculation = calculateFinalSettlement({
    joiningDate,
    rentCycleAnchorDay: tenancy.rentCycleAnchorDay,
    actualVacatingDate: input.actualVacatingDate,
    lastChargeableDate,
    monthlyCycleRentPaise: cycleMonthlyRentPaise,
    minimumStayMonths: tenancy.policyVersion.minimumStayMonths,
    notice: activeNotice
      ? {
          submissionDate: utcDateToLocalDate(activeNotice.submissionDate),
          fullyCompliantDate: utcDateToLocalDate(activeNotice.fullyCompliantDate),
          earliestToleratedDate: utcDateToLocalDate(activeNotice.earliestToleratedDate),
          status: activeNotice.status,
        }
      : null,
    availableDepositPaise: depositSummary.availableDepositPaise,
    previousRentArrearsPaise,
    finalCycleAlreadyPaidPaise: finalCyclePaidPaise,
    pendingElectricityPaise,
    provisionalElectricityPaise: input.provisionalElectricityPaise ?? 0,
    defaultCleaningChargePaise: existingCleaningChargeId
      ? 0
      : tenancy.policyVersion.cleaningChargePaise,
    otherDeductionsPaise: (input.otherDeductionsPaise ?? 0) + existingOtherUnpaidPaise,
    availableAdvanceCreditsPaise,
    waiveNoticeFullCycleRule: input.waiveNoticeFullCycleRule,
    overriddenFinalRentPaise: input.overriddenFinalRentPaise,
    overriddenCleaningChargePaise: input.overriddenCleaningChargePaise,
  });

  return {
    tenancyId: tenancy.id,
    tenantName: tenancy.tenant.fullLegalName,
    bedCode: tenancy.currentBed?.code ?? null,
    joiningDate,
    policyVersionNumber: tenancy.policyVersion.versionNumber,
    calculation,
    finalCycleChargeId: finalCycleCharge?.id ?? null,
    finalCycleOriginalAmountPaise: finalCycleCharge?.adjustedAmountPaise ?? 0,
    finalCyclePaidPaise,
    existingCleaningChargeId,
  };
}

export async function previewSettlement(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: {
    tenancyId: string;
    actualVacatingDate: LocalDateString;
    lastChargeableDate?: LocalDateString;
    provisionalElectricityPaise?: number;
    otherDeductionsPaise?: number;
    waiveNoticeFullCycleRule?: boolean;
    overriddenFinalRentPaise?: number | null;
    overriddenCleaningChargePaise?: number | null;
  }
) {
  assertPermission(actor, PERMISSIONS.PREPARE_CHECKOUT);
  return buildSettlementPreview(prisma, actor.propertyId, input);
}

export async function createOrFinalizeSettlement(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: {
    tenancyId: string;
    actualVacatingDate: LocalDateString;
    lastChargeableDate?: LocalDateString;
    provisionalElectricityPaise?: number;
    otherDeductions: Array<{
      label: string;
      amountPaise: number;
      itemType: "DAMAGE_DEDUCTION" | "OTHER_CHARGE";
      notes?: string | null;
    }>;
    earlyCheckoutApproved: boolean;
    earlyCheckoutReason?: string | null;
    waiveNoticeFullCycleRule: boolean;
    overriddenFinalRentPaise?: number | null;
    overriddenCleaningChargePaise?: number | null;
    overrideReason?: string | null;
    submitForApproval?: boolean;
    finalizeNow?: boolean;
  }
) {
  assertPermission(actor, PERMISSIONS.PREPARE_CHECKOUT);

  const hasFinancialOverride =
    input.waiveNoticeFullCycleRule ||
    (input.overriddenFinalRentPaise !== undefined && input.overriddenFinalRentPaise !== null) ||
    (input.overriddenCleaningChargePaise !== undefined &&
      input.overriddenCleaningChargePaise !== null);

  if (hasFinancialOverride) {
    assertOwner(actor);
    if (!input.overrideReason || input.overrideReason.trim().length < 5) {
      throw new Error("An override reason (at least 5 characters) is required when modifying calculated settlement amounts");
    }
  }

  if (input.earlyCheckoutApproved) {
    assertOwner(actor);
    if (!input.earlyCheckoutReason || input.earlyCheckoutReason.trim().length < 5) {
      throw new Error("An approval reason is required for early checkout before lock-in completion");
    }
  }

  if (input.finalizeNow) {
    assertPermission(actor, PERMISSIONS.APPROVE_DEPOSIT_REFUND);
  }

  // Ensure rent charges up to actualVacatingDate exist first if finalizing
  if (input.finalizeNow) {
    await runRentGenerationJob(prisma, {
      propertyId: actor.propertyId,
      asOfDate: input.actualVacatingDate,
      triggeredBy: "MANUAL",
      actor,
    });
  }

  return prisma.$transaction(async (tx) => {
    const tenancy = await tx.tenancy.findUniqueOrThrow({
      where: { id: input.tenancyId },
      include: {
        notices: {
          where: { status: { notIn: ["WITHDRAWN", "COMPLETED"] } },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        policyVersion: true,
      },
    });

    if (tenancy.propertyId !== actor.propertyId) {
      throw new Error("Cross-property access forbidden");
    }
    if (tenancy.status === "VACATED") {
      throw new Error("This tenancy has already been checked out");
    }

    const existingActiveSettlement = await tx.settlement.findFirst({
      where: {
        tenancyId: tenancy.id,
        status: { in: ["APPROVED", "REFUND_PENDING", "RECOVERY_PENDING", "SETTLED"] },
      },
    });
    if (existingActiveSettlement) {
      throw new Error("An active or completed settlement already exists for this tenancy");
    }

    const otherDeductionsTotal = input.otherDeductions.reduce(
      (s, d) => s + d.amountPaise,
      0
    );

    const preview = await buildSettlementPreview(tx, actor.propertyId, {
      tenancyId: tenancy.id,
      actualVacatingDate: input.actualVacatingDate,
      lastChargeableDate: input.lastChargeableDate,
      provisionalElectricityPaise: input.provisionalElectricityPaise,
      otherDeductionsPaise: otherDeductionsTotal,
      waiveNoticeFullCycleRule: input.waiveNoticeFullCycleRule,
      overriddenFinalRentPaise: input.overriddenFinalRentPaise,
      overriddenCleaningChargePaise: input.overriddenCleaningChargePaise,
    });

    const calc = preview.calculation;

    if (!calc.lockInCompliant && input.finalizeNow && !input.earlyCheckoutApproved) {
      throw new Error(
        `Early checkout before minimum stay completion (${calc.minimumStayCompletionDate}) requires explicit owner approval`
      );
    }

    let status: SettlementStatus = "DRAFT";
    if (input.finalizeNow) {
      if (calc.settlementBalancePaise > 0) status = "REFUND_PENDING";
      else if (calc.settlementBalancePaise < 0) status = "RECOVERY_PENDING";
      else status = "SETTLED";
    } else if (input.submitForApproval) {
      status = "PENDING_OWNER_APPROVAL";
    }

    const settlement = await tx.settlement.create({
      data: {
        propertyId: actor.propertyId,
        tenancyId: tenancy.id,
        noticeId: tenancy.notices[0]?.id ?? null,
        actualVacatingDate: localDateToUtcDate(input.actualVacatingDate),
        lastChargeableDate: localDateToUtcDate(calc.lastChargeableDate),
        finalCycleStart: localDateToUtcDate(calc.finalCycleStart),
        finalCycleEndExclusive: localDateToUtcDate(calc.finalCycleEndExclusive),
        chargeableDays: calc.chargeableDays,
        totalCycleDays: calc.totalCycleDays,
        noticeCompliance: calc.noticeCompliance,
        lockInCompliant: calc.lockInCompliant,
        earlyCheckoutApproved: input.earlyCheckoutApproved,
        earlyCheckoutApprovedById: input.earlyCheckoutApproved ? actor.id : null,
        earlyCheckoutApprovedAt: input.earlyCheckoutApproved ? new Date() : null,
        earlyCheckoutReason: input.earlyCheckoutReason ?? null,
        status,
        availableDepositPaise: calc.availableDepositPaise,
        calculatedFinalRentPaise: calc.calculatedFinalRentPaise,
        overriddenFinalRentPaise: input.overriddenFinalRentPaise ?? null,
        previousRentArrearsPaise: calc.previousRentArrearsPaise,
        pendingElectricityPaise: calc.pendingElectricityPaise,
        provisionalElectricityPaise: calc.provisionalElectricityPaise,
        cleaningChargePaise: calc.defaultCleaningChargePaise,
        overriddenCleaningPaise: input.overriddenCleaningChargePaise ?? null,
        otherDeductionsPaise: calc.otherDeductionsPaise,
        eligibleCreditsPaise: calc.eligibleCreditsPaise,
        settlementBalancePaise: calc.settlementBalancePaise,
        overrideReason: input.overrideReason ?? null,
        approvedById: input.finalizeNow ? actor.id : null,
        approvedAt: input.finalizeNow ? new Date() : null,
        createdById: actor.id,
      },
    });

    // Line items snapshot
    await tx.settlementLineItem.createMany({
      data: [
        {
          settlementId: settlement.id,
          itemType: "DEPOSIT_HELD",
          label: "Available security deposit",
          calculatedAmountPaise: calc.availableDepositPaise,
          finalAmountPaise: calc.availableDepositPaise,
        },
        {
          settlementId: settlement.id,
          itemType: "FINAL_RENT",
          label: `Final cycle rent (${calc.finalCycleStart} to ${calc.finalCycleEndInclusive})`,
          calculatedAmountPaise: calc.calculatedFinalRentPaise,
          finalAmountPaise: calc.effectiveFinalRentPaise,
        },
        {
          settlementId: settlement.id,
          itemType: "CLEANING",
          label: "One-time checkout cleaning charge",
          calculatedAmountPaise: calc.defaultCleaningChargePaise,
          finalAmountPaise: calc.effectiveCleaningChargePaise,
        },
        ...(calc.excessRentCreditPaise > 0
          ? [
              {
                settlementId: settlement.id,
                itemType: "EXCESS_RENT_CREDIT" as const,
                label: "Excess rent paid for final cycle",
                calculatedAmountPaise: calc.excessRentCreditPaise,
                finalAmountPaise: calc.excessRentCreditPaise,
              },
            ]
          : []),
        ...input.otherDeductions.map((d) => ({
          settlementId: settlement.id,
          itemType: d.itemType,
          label: d.label,
          calculatedAmountPaise: d.amountPaise,
          finalAmountPaise: d.amountPaise,
          notes: d.notes ?? null,
        })),
      ],
    });

    if (input.finalizeNow) {
      // 1. Adjust final cycle rent charge if already generated for full ₹2,000 and effective rent differs
      if (preview.finalCycleChargeId) {
        const delta = calc.effectiveFinalRentPaise - preview.finalCycleOriginalAmountPaise;
        if (delta !== 0) {
          await tx.chargeAdjustment.create({
            data: {
              chargeId: preview.finalCycleChargeId,
              deltaPaise: delta,
              reason: `Checkout proration/adjustment (${calc.noticeCompliance})`,
              approvedById: actor.id,
            },
          });
          await tx.billingCharge.update({
            where: { id: preview.finalCycleChargeId },
            data: { adjustedAmountPaise: calc.effectiveFinalRentPaise },
          });
        }
      } else if (calc.effectiveFinalRentPaise > 0) {
        const cycle = findRentalCycleForDate(
          preview.joiningDate,
          tenancy.rentCycleAnchorDay,
          calc.lastChargeableDate
        );
        await tx.billingCharge.create({
          data: {
            propertyId: actor.propertyId,
            tenancyId: tenancy.id,
            chargeType: "RENT",
            cycleIndex: cycle.cycleIndex,
            periodStart: localDateToUtcDate(cycle.startInclusive),
            periodEndExclusive: localDateToUtcDate(cycle.endExclusive),
            dueDate: localDateToUtcDate(cycle.dueDate),
            originalAmountPaise: calc.effectiveFinalRentPaise,
            adjustedAmountPaise: calc.effectiveFinalRentPaise,
            status: "UNPAID",
            description: `Final cycle rent (${cycle.startInclusive} to ${cycle.endInclusiveDisplay})`,
            settlementId: settlement.id,
            createdById: actor.id,
          },
        });
      }

      // 2. Create one-time ₹250 cleaning charge (only if not already created)
      if (!preview.existingCleaningChargeId && calc.effectiveCleaningChargePaise > 0) {
        await tx.billingCharge.create({
          data: {
            propertyId: actor.propertyId,
            tenancyId: tenancy.id,
            chargeType: "CLEANING",
            dueDate: localDateToUtcDate(input.actualVacatingDate),
            originalAmountPaise: calc.effectiveCleaningChargePaise,
            adjustedAmountPaise: calc.effectiveCleaningChargePaise,
            status: "UNPAID",
            description: "One-time checkout cleaning charge",
            settlementId: settlement.id,
            createdById: actor.id,
          },
        });
      }

      // 3. Create any documented damage/other deduction charges
      for (const ded of input.otherDeductions) {
        await tx.billingCharge.create({
          data: {
            propertyId: actor.propertyId,
            tenancyId: tenancy.id,
            chargeType: ded.itemType === "DAMAGE_DEDUCTION" ? "DAMAGE" : "OTHER",
            dueDate: localDateToUtcDate(input.actualVacatingDate),
            originalAmountPaise: ded.amountPaise,
            adjustedAmountPaise: ded.amountPaise,
            status: "UNPAID",
            description: ded.label,
            settlementId: settlement.id,
            createdById: actor.id,
          },
        });
      }

      // 4. Record deposit deduction for dues covered by deposit
      const depositUsedForDues = Math.min(
        calc.availableDepositPaise,
        Math.max(0, calc.totalOperationalDuesPaise - calc.eligibleCreditsPaise)
      );
      if (depositUsedForDues > 0) {
        await tx.depositTransaction.create({
          data: {
            propertyId: actor.propertyId,
            tenancyId: tenancy.id,
            settlementId: settlement.id,
            txnType: "DEDUCTION",
            amountPaise: -depositUsedForDues,
            txnDate: localDateToUtcDate(input.actualVacatingDate),
            reason: "Final checkout settlement deduction",
            approvedById: actor.id,
            recordedById: actor.id,
          },
        });
      }

      // 5. Close active bed occupancy and release bed (even if refund is still pending!)
      const activeOcc = await tx.bedOccupancy.findFirst({
        where: { tenancyId: tenancy.id, endDate: null },
      });
      if (activeOcc) {
        await tx.bedOccupancy.update({
          where: { id: activeOcc.id },
          data: { endDate: localDateToUtcDate(input.actualVacatingDate) },
        });
      }

      if (tenancy.currentBedId) {
        await tx.bed.update({
          where: { id: tenancy.currentBedId },
          data: { status: "VACANT" },
        });
      }

      await tx.tenancy.update({
        where: { id: tenancy.id },
        data: {
          status: "VACATED",
          actualVacatingDate: localDateToUtcDate(input.actualVacatingDate),
          currentBedId: null,
        },
      });

      if (tenancy.notices[0]) {
        await tx.notice.update({
          where: { id: tenancy.notices[0].id },
          data: {
            actualVacatingDate: localDateToUtcDate(input.actualVacatingDate),
            status: "COMPLETED",
            updatedById: actor.id,
          },
        });
      }

      await recomputeChargeStatusesForTenancy(tx, tenancy.id, input.actualVacatingDate);

      const year = todayIST().slice(0, 4);
      const rcpCount = await tx.receipt.count();
      const rcpNum = `STL-${year}-${String(rcpCount + 1).padStart(5, "0")}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
      await tx.receipt.create({
        data: {
          propertyId: actor.propertyId,
          receiptNumber: rcpNum,
          receiptType: "FINAL_SETTLEMENT",
          settlementId: settlement.id,
          tenancyId: tenancy.id,
          amountPaise: Math.abs(calc.settlementBalancePaise),
          generatedById: actor.id,
        },
      });
    }

    await recordAuditLog(tx, {
      propertyId: actor.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: input.finalizeNow ? "SETTLEMENT_FINALIZED" : "SETTLEMENT_PREPARED",
      entityType: "Settlement",
      entityId: settlement.id,
      newValues: {
        tenancyId: tenancy.id,
        actualVacatingDate: input.actualVacatingDate,
        noticeCompliance: calc.noticeCompliance,
        lockInCompliant: calc.lockInCompliant,
        settlementBalancePaise: calc.settlementBalancePaise,
        status,
      },
      reason: input.overrideReason ?? input.earlyCheckoutReason ?? null,
    });

    return settlement;
  });
}

export async function recordSettlementRefundPayment(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: {
    settlementId: string;
    amountPaise: number;
    refundDate: LocalDateString;
    paymentMethod: PaymentMethod;
    transactionRef?: string | null;
    notes?: string | null;
  }
) {
  assertOwner(actor);

  return prisma.$transaction(async (tx) => {
    const settlement = await tx.settlement.findUniqueOrThrow({
      where: { id: input.settlementId },
    });

    if (settlement.propertyId !== actor.propertyId) {
      throw new Error("Cross-property access forbidden");
    }
    if (settlement.status !== "REFUND_PENDING") {
      throw new Error(`Refund cannot be recorded when settlement status is ${settlement.status}`);
    }

    const totalPayable = settlement.settlementBalancePaise;
    if (totalPayable <= 0) {
      throw new Error("This settlement does not have a positive refund payable");
    }

    const remainingRefund = totalPayable - settlement.actualRefundPaidPaise;
    if (input.amountPaise > remainingRefund) {
      throw new Error(
        `Refund amount (${input.amountPaise}) exceeds remaining payable refund (${remainingRefund})`
      );
    }

    // Refund is a liability repayment in DepositTransaction, NOT an operating expense
    await tx.depositTransaction.create({
      data: {
        propertyId: settlement.propertyId,
        tenancyId: settlement.tenancyId,
        settlementId: settlement.id,
        txnType: "REFUND",
        amountPaise: -input.amountPaise,
        paymentMethod: input.paymentMethod,
        transactionRef: input.transactionRef ?? null,
        txnDate: localDateToUtcDate(input.refundDate),
        reason: input.notes || "Final settlement deposit refund paid",
        approvedById: actor.id,
        recordedById: actor.id,
      },
    });

    const newPaidTotal = settlement.actualRefundPaidPaise + input.amountPaise;
    const isFullyPaid = newPaidTotal >= totalPayable;

    const updated = await tx.settlement.update({
      where: { id: settlement.id },
      data: {
        actualRefundPaidPaise: newPaidTotal,
        refundPaidDate: localDateToUtcDate(input.refundDate),
        refundPaymentMethod: input.paymentMethod,
        refundTransactionRef: input.transactionRef ?? null,
        refundRecordedById: actor.id,
        status: isFullyPaid ? "SETTLED" : "REFUND_PENDING",
      },
    });

    await recordAuditLog(tx, {
      propertyId: settlement.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "SETTLEMENT_REFUND_PAID",
      entityType: "Settlement",
      entityId: settlement.id,
      newValues: {
        amountPaise: input.amountPaise,
        refundDate: input.refundDate,
        paymentMethod: input.paymentMethod,
        status: updated.status,
      },
    });

    return updated;
  });
}

export async function reverseSettlement(
  prisma: PrismaClient,
  actor: AuthContextUser,
  settlementId: string,
  reason: string
) {
  assertOwner(actor);

  return prisma.$transaction(async (tx) => {
    const settlement = await tx.settlement.findUniqueOrThrow({
      where: { id: settlementId },
    });

    if (settlement.propertyId !== actor.propertyId) {
      throw new Error("Cross-property access forbidden");
    }
    if (settlement.status === "REVERSED") {
      throw new Error("Settlement is already reversed");
    }
    if (settlement.actualRefundPaidPaise > 0) {
      throw new Error("Cannot reverse a settlement after cash refund has already been paid");
    }

    await tx.depositTransaction.updateMany({
      where: { settlementId: settlement.id, isReversed: false },
      data: { isReversed: true },
    });

    await tx.billingCharge.updateMany({
      where: { settlementId: settlement.id, isReversed: false },
      data: {
        isReversed: true,
        status: "REVERSED",
        reversedById: actor.id,
        reversedAt: new Date(),
        reversalReason: reason,
      },
    });

    await tx.receipt.updateMany({
      where: { settlementId: settlement.id },
      data: { isReversed: true, reversedReason: reason },
    });

    const updated = await tx.settlement.update({
      where: { id: settlement.id },
      data: {
        status: "REVERSED",
        reversedById: actor.id,
        reversedAt: new Date(),
        reversalReason: reason,
      },
    });

    await recordAuditLog(tx, {
      propertyId: settlement.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "SETTLEMENT_REVERSED",
      entityType: "Settlement",
      entityId: settlement.id,
      reason,
    });

    return updated;
  });
}
