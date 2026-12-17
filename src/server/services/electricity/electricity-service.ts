import { PrismaClient } from "@prisma/client";
import {
  AuthContextUser,
  assertOwner,
  assertPermission,
  PERMISSIONS,
} from "@/server/authorization/permissions";
import {
  LocalDateString,
  localDateToUtcDate,
  todayIST,
  utcDateToLocalDate,
} from "@/lib/dates/calendar";
import {
  calculateEqualElectricityAllocation,
  findEligibleTenanciesForElectricity,
} from "./allocator";
import { recordAuditLog } from "../audit/logger";
import { recomputeChargeStatusesForTenancy } from "../billing/billing-service";

export async function previewElectricityAllocation(
  prisma: PrismaClient,
  propertyId: string,
  input: {
    periodStart: LocalDateString;
    periodEnd: LocalDateString;
    totalAmountPaise: number;
    eligibleTenancyIds?: string[];
  }
) {
  const tenancies = await prisma.tenancy.findMany({
    where: {
      propertyId,
      status: { in: ["ACTIVE", "NOTICE_SERVING", "VACATED"] },
    },
    include: {
      tenant: true,
      currentBed: true,
      occupancies: {
        orderBy: { startDate: "desc" },
        take: 1,
        include: { bed: true },
      },
    },
  });

  const candidates = tenancies.map((t) => ({
    tenancyId: t.id,
    tenantName: t.tenant.fullLegalName,
    bedCode: t.currentBed?.code ?? t.occupancies[0]?.bed.code ?? "UNASSIGNED",
    status: t.status,
    joiningDate: utcDateToLocalDate(t.joiningDate),
    actualVacatingDate: t.actualVacatingDate ? utcDateToLocalDate(t.actualVacatingDate) : null,
  }));

  const defaultEligible = findEligibleTenanciesForElectricity(
    candidates,
    input.periodStart,
    input.periodEnd
  );

  const selected =
    input.eligibleTenancyIds && input.eligibleTenancyIds.length > 0
      ? candidates.filter((c) => input.eligibleTenancyIds!.includes(c.tenancyId))
      : defaultEligible;

  const shares =
    selected.length > 0
      ? calculateEqualElectricityAllocation(input.totalAmountPaise, selected)
      : [];

  return {
    candidates,
    defaultEligibleIds: defaultEligible.map((d) => d.tenancyId),
    shares,
  };
}

export async function createAndConfirmElectricityBill(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: {
    billNumber?: string | null;
    periodStart: LocalDateString;
    periodEnd: LocalDateString;
    issueDate: LocalDateString;
    dueDate: LocalDateString;
    totalAmountPaise: number;
    meterReading?: string | null;
    unitsConsumed?: number | null;
    billDocId?: string | null;
    notes?: string | null;
    eligibleTenancyIds?: string[];
    ownerAdjustmentReason?: string | null;
  }
) {
  assertPermission(actor, PERMISSIONS.CREATE_ELECTRICITY_BILL);

  const preview = await previewElectricityAllocation(prisma, actor.propertyId, {
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    totalAmountPaise: input.totalAmountPaise,
    eligibleTenancyIds: input.eligibleTenancyIds,
  });

  const isOwnerAdjusted =
    Boolean(input.eligibleTenancyIds && input.eligibleTenancyIds.length > 0) &&
    (input.eligibleTenancyIds!.length !== preview.defaultEligibleIds.length ||
      input.eligibleTenancyIds!.some((id) => !preview.defaultEligibleIds.includes(id)));

  if (isOwnerAdjusted && actor.role !== "OWNER") {
    throw new Error("Only the property owner can manually adjust electricity bill eligibility");
  }

  if (preview.shares.length === 0) {
    throw new Error("No eligible tenants found for the specified electricity billing period");
  }

  return prisma.$transaction(async (tx) => {
    const bill = await tx.electricityBill.create({
      data: {
        propertyId: actor.propertyId,
        billNumber: input.billNumber ?? null,
        periodStart: localDateToUtcDate(input.periodStart),
        periodEnd: localDateToUtcDate(input.periodEnd),
        issueDate: localDateToUtcDate(input.issueDate),
        dueDate: localDateToUtcDate(input.dueDate),
        totalAmountPaise: input.totalAmountPaise,
        meterReading: input.meterReading ?? null,
        unitsConsumed: input.unitsConsumed ?? null,
        billDocId: input.billDocId ?? null,
        notes: input.notes ?? null,
        status: "ALLOCATED",
        confirmedById: actor.id,
        confirmedAt: new Date(),
        createdById: actor.id,
      },
    });

    const today = todayIST();

    for (const share of preview.shares) {
      const allocation = await tx.electricityBillAllocation.create({
        data: {
          billId: bill.id,
          tenancyId: share.tenancyId,
          amountPaise: share.amountPaise,
          eligibilityReason:
            isOwnerAdjusted && input.ownerAdjustmentReason
              ? `${share.eligibilityReason} (${input.ownerAdjustmentReason})`
              : share.eligibilityReason,
          isOwnerAdjusted,
        },
      });

      await tx.billingCharge.create({
        data: {
          propertyId: actor.propertyId,
          tenancyId: share.tenancyId,
          chargeType: "ELECTRICITY",
          periodStart: localDateToUtcDate(input.periodStart),
          periodEndExclusive: localDateToUtcDate(input.periodEnd),
          dueDate: localDateToUtcDate(input.dueDate),
          originalAmountPaise: share.amountPaise,
          adjustedAmountPaise: share.amountPaise,
          status: input.dueDate < today ? "OVERDUE" : input.dueDate === today ? "DUE_TODAY" : "UNPAID",
          description: `Electricity (${input.periodStart} to ${input.periodEnd})${input.billNumber ? ` • Bill #${input.billNumber}` : ""}`,
          electricityAllocationId: allocation.id,
          createdById: actor.id,
        },
      });

      await recomputeChargeStatusesForTenancy(tx, share.tenancyId, today);
    }

    await recordAuditLog(tx, {
      propertyId: actor.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "ELECTRICITY_BILL_ALLOCATED",
      entityType: "ElectricityBill",
      entityId: bill.id,
      newValues: {
        totalAmountPaise: input.totalAmountPaise,
        tenantCount: preview.shares.length,
        isOwnerAdjusted,
        shares: preview.shares.map((s) => ({
          tenancyId: s.tenancyId,
          amountPaise: s.amountPaise,
        })),
      },
      reason: input.ownerAdjustmentReason ?? null,
    });

    return { bill, shares: preview.shares };
  });
}

export async function reverseElectricityBill(
  prisma: PrismaClient,
  actor: AuthContextUser,
  billId: string,
  reason: string
) {
  assertOwner(actor);

  return prisma.$transaction(async (tx) => {
    const bill = await tx.electricityBill.findUniqueOrThrow({
      where: { id: billId },
      include: {
        allocations: {
          where: { isReversed: false },
          include: {
            charge: {
              include: { allocations: { where: { isReversed: false } } },
            },
          },
        },
      },
    });

    if (bill.propertyId !== actor.propertyId) {
      throw new Error("Cross-property access forbidden");
    }
    if (bill.status === "REVERSED") {
      throw new Error("Electricity bill is already reversed");
    }

    for (const alloc of bill.allocations) {
      if (alloc.charge && alloc.charge.allocations.length > 0) {
        throw new Error(
          "Cannot reverse an electricity bill that already has payments allocated. Reverse those payments first."
        );
      }
    }

    await tx.electricityBill.update({
      where: { id: bill.id },
      data: { status: "REVERSED" },
    });

    await tx.electricityBillAllocation.updateMany({
      where: { billId: bill.id, isReversed: false },
      data: { isReversed: true },
    });

    for (const alloc of bill.allocations) {
      if (alloc.charge) {
        await tx.billingCharge.update({
          where: { id: alloc.charge.id },
          data: {
            isReversed: true,
            status: "REVERSED",
            reversedById: actor.id,
            reversedAt: new Date(),
            reversalReason: reason,
          },
        });
      }
    }

    await recordAuditLog(tx, {
      propertyId: actor.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "ELECTRICITY_BILL_REVERSED",
      entityType: "ElectricityBill",
      entityId: bill.id,
      reason,
    });

    return { reversed: true };
  });
}

export async function markElectricityProviderPaid(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: {
    billId: string;
    paidDate: LocalDateString;
    paymentMethod: "CASH" | "UPI" | "BANK_TRANSFER" | "OTHER";
    transactionRef?: string | null;
    recordExpenseEntry: boolean;
  }
) {
  assertPermission(actor, PERMISSIONS.RECORD_EXPENSE);

  return prisma.$transaction(async (tx) => {
    const bill = await tx.electricityBill.findUniqueOrThrow({
      where: { id: input.billId },
    });

    if (bill.propertyId !== actor.propertyId) {
      throw new Error("Cross-property access forbidden");
    }

    const updated = await tx.electricityBill.update({
      where: { id: bill.id },
      data: {
        providerPaid: true,
        providerPaidDate: localDateToUtcDate(input.paidDate),
        providerPaymentRef: input.transactionRef ?? null,
      },
    });

    if (input.recordExpenseEntry) {
      await tx.expense.create({
        data: {
          propertyId: actor.propertyId,
          category: "ELECTRICITY_PROVIDER",
          amountPaise: bill.totalAmountPaise,
          expenseDate: localDateToUtcDate(input.paidDate),
          vendor: "MSEDCL / Electricity Provider",
          paymentMethod: input.paymentMethod,
          electricityBillId: bill.id,
          notes: `Provider payment for bill ${bill.billNumber || bill.id.slice(0, 8)}`,
          recordedById: actor.id,
        },
      });
    }

    await recordAuditLog(tx, {
      propertyId: actor.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "ELECTRICITY_PROVIDER_PAID",
      entityType: "ElectricityBill",
      entityId: bill.id,
      newValues: {
        providerPaid: true,
        paidDate: input.paidDate,
        transactionRef: input.transactionRef,
      },
    });

    return updated;
  });
}
