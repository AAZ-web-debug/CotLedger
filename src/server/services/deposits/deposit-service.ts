import { Prisma, PrismaClient } from "@prisma/client";
import { AuthContextUser, assertOwner } from "@/server/authorization/permissions";
import { localDateToUtcDate, LocalDateString } from "@/lib/dates/calendar";
import { recordAuditLog } from "../audit/logger";

export interface DepositLedgerSummary {
  requiredDepositPaise: number;
  collectedPaise: number;
  deductedPaise: number;
  refundedPaise: number;
  adjustedPaise: number;
  pendingDepositPaise: number;
  availableDepositPaise: number;
}

export async function getTenancyDepositSummary(
  tx: Prisma.TransactionClient | PrismaClient,
  tenancyId: string,
  requiredDepositPaise: number
): Promise<DepositLedgerSummary> {
  const txns = await tx.depositTransaction.findMany({
    where: { tenancyId, isReversed: false },
  });

  let collectedPaise = 0;
  let deductedPaise = 0;
  let refundedPaise = 0;
  let adjustedPaise = 0;

  for (const t of txns) {
    if (t.txnType === "COLLECTION" || t.txnType === "OPENING_BALANCE") {
      collectedPaise += t.amountPaise;
    } else if (t.txnType === "DEDUCTION") {
      deductedPaise += Math.abs(t.amountPaise);
    } else if (t.txnType === "REFUND") {
      refundedPaise += Math.abs(t.amountPaise);
    } else if (t.txnType === "ADJUSTMENT") {
      adjustedPaise += t.amountPaise;
    }
  }

  const pendingDepositPaise = Math.max(0, requiredDepositPaise - collectedPaise);
  const availableDepositPaise = Math.max(
    0,
    collectedPaise - deductedPaise - refundedPaise + adjustedPaise
  );

  return {
    requiredDepositPaise,
    collectedPaise,
    deductedPaise,
    refundedPaise,
    adjustedPaise,
    pendingDepositPaise,
    availableDepositPaise,
  };
}

export async function recordOwnerDepositAdjustment(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: {
    tenancyId: string;
    deltaPaise: number;
    txnDate: LocalDateString;
    reason: string;
  }
) {
  assertOwner(actor);

  return prisma.$transaction(async (tx) => {
    const tenancy = await tx.tenancy.findUniqueOrThrow({
      where: { id: input.tenancyId },
    });

    if (tenancy.propertyId !== actor.propertyId) {
      throw new Error("Cross-property access forbidden");
    }

    const summary = await getTenancyDepositSummary(
      tx,
      tenancy.id,
      tenancy.requiredDepositPaise
    );

    if (summary.availableDepositPaise + input.deltaPaise < 0) {
      throw new Error("Adjustment would make available deposit negative");
    }

    const entry = await tx.depositTransaction.create({
      data: {
        propertyId: tenancy.propertyId,
        tenancyId: tenancy.id,
        txnType: "ADJUSTMENT",
        amountPaise: input.deltaPaise,
        txnDate: localDateToUtcDate(input.txnDate),
        reason: input.reason,
        approvedById: actor.id,
        recordedById: actor.id,
      },
    });

    await recordAuditLog(tx, {
      propertyId: tenancy.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "DEPOSIT_ADJUSTED",
      entityType: "DepositTransaction",
      entityId: entry.id,
      newValues: { tenancyId: tenancy.id, deltaPaise: input.deltaPaise },
      reason: input.reason,
    });

    return entry;
  });
}
