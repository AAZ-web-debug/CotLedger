import { Prisma, PrismaClient } from "@prisma/client";
import { AuthContextUser, AuthorizationError } from "@/server/authorization/permissions";
import { recordAuditLog } from "../audit/logger";
import { removeStoredDocumentFile } from "../documents/storage-service";

export interface DeletionEligibility {
  eligible: boolean;
  blockers: string[];
  counts: {
    charges: number;
    payments: number;
    paymentAllocations: number;
    depositTxns: number;
    creditEntries: number;
    openingBalance: number;
    settlements: number;
    receipts: number;
    occupancies: number;
    notices: number;
    complaints: number;
    electricityAllocations: number;
    reminders: number;
    documents: number;
  };
  willReleaseBedCode: string | null;
}

export async function evaluateTenantDeletionEligibility(
  db: PrismaClient | Prisma.TransactionClient,
  tenancyId: string
): Promise<DeletionEligibility> {
  const tenancy = await db.tenancy.findUniqueOrThrow({
    where: { id: tenancyId },
    include: {
      currentBed: { select: { code: true } },
    },
  });

  const [
    charges,
    payments,
    paymentAllocations,
    depositTxns,
    creditEntries,
    openingBalance,
    settlements,
    receipts,
    occupancies,
    notices,
    complaints,
    electricityAllocations,
    reminders,
    documents,
  ] = await Promise.all([
    db.billingCharge.count({ where: { tenancyId } }),
    db.payment.count({ where: { tenancyId } }),
    db.paymentAllocation.count({ where: { payment: { tenancyId } } }),
    db.depositTransaction.count({ where: { tenancyId } }),
    db.creditLedgerEntry.count({ where: { tenancyId } }),
    db.openingBalance.count({ where: { tenancyId } }),
    db.settlement.count({ where: { tenancyId } }),
    db.receipt.count({ where: { tenancyId } }),
    db.bedOccupancy.count({ where: { tenancyId } }),
    db.notice.count({ where: { tenancyId } }),
    db.complaint.count({ where: { tenancyId } }),
    db.electricityBillAllocation.count({ where: { tenancyId } }),
    db.reminder.count({ where: { tenancyId } }),
    db.tenantDocument.count({ where: { tenantId: tenancy.tenantId, deletedAt: null } }),
  ]);

  const blockers: string[] = [];
  if (charges > 0) blockers.push(`${charges} rent/billing charge record(s)`);
  if (payments > 0) blockers.push(`${payments} payment record(s)`);
  if (paymentAllocations > 0) blockers.push(`${paymentAllocations} payment allocation(s)`);
  if (depositTxns > 0) blockers.push(`${depositTxns} security deposit transaction(s)`);
  if (creditEntries > 0) blockers.push(`${creditEntries} advance credit ledger entry(ies)`);
  if (openingBalance > 0) blockers.push("migrated opening balance record");
  if (settlements > 0) blockers.push(`${settlements} settlement record(s)`);
  if (receipts > 0) blockers.push(`${receipts} issued receipt(s)`);
  if (occupancies > 0) blockers.push(`${occupancies} bed occupancy interval(s)`);
  if (notices > 0) blockers.push(`${notices} vacating notice record(s)`);
  if (complaints > 0) blockers.push(`${complaints} complaint/incident record(s)`);
  if (electricityAllocations > 0)
    blockers.push(`${electricityAllocations} electricity bill allocation(s)`);
  if (reminders > 0) blockers.push(`${reminders} reminder log entry(ies)`);

  return {
    eligible: blockers.length === 0,
    blockers,
    counts: {
      charges,
      payments,
      paymentAllocations,
      depositTxns,
      creditEntries,
      openingBalance,
      settlements,
      receipts,
      occupancies,
      notices,
      complaints,
      electricityAllocations,
      reminders,
      documents,
    },
    willReleaseBedCode: tenancy.currentBed?.code ?? null,
  };
}

export async function deleteEligibleTenantPermanently(
  prisma: PrismaClient,
  actor: AuthContextUser,
  tenancyId: string,
  reason: string
): Promise<{
  deletedTenantId: string;
  deletedTenancyId: string;
  releasedBedCode: string | null;
  documentsRemoved: number;
  storageCleanupWarnings: string[];
}> {
  if (actor.role !== "OWNER") {
    throw new AuthorizationError(
      "Only the property owner can permanently delete tenant records."
    );
  }

  const txResult = await prisma.$transaction(async (tx) => {
    const tenancy = await tx.tenancy.findUniqueOrThrow({
      where: { id: tenancyId },
      include: {
        tenant: {
          include: {
            documents: true,
          },
        },
        currentBed: true,
      },
    });

    if (tenancy.propertyId !== actor.propertyId) {
      throw new AuthorizationError("Cross-property tenant deletion is forbidden.");
    }

    const eligibility = await evaluateTenantDeletionEligibility(tx, tenancyId);
    if (!eligibility.eligible) {
      throw new Error(
        `Cannot permanently delete ${tenancy.tenant.fullLegalName} because historical/financial records exist: ${eligibility.blockers.join(
          ", "
        )}. Complete checkout & settlement or archive the vacated record instead.`
      );
    }

    const otherTenancies = await tx.tenancy.count({
      where: { tenantId: tenancy.tenantId, id: { not: tenancyId } },
    });
    if (otherTenancies > 0) {
      throw new Error(
        "Cannot permanently delete because this resident has multiple historical tenancy records."
      );
    }

    const docPaths = tenancy.tenant.documents
      .filter((d) => !d.deletedAt)
      .map((d) => d.storagePath);

    let releasedBedCode: string | null = null;
    if (tenancy.currentBedId) {
      const otherBedUse = await tx.tenancy.count({
        where: {
          currentBedId: tenancy.currentBedId,
          id: { not: tenancyId },
          status: { in: ["ACTIVE", "NOTICE_SERVING", "UPCOMING"] },
        },
      });
      const activeBedOcc = await tx.bedOccupancy.count({
        where: { bedId: tenancy.currentBedId, endDate: null },
      });
      if (otherBedUse === 0 && activeBedOcc === 0) {
        await tx.bed.update({
          where: { id: tenancy.currentBedId },
          data: { status: "VACANT" },
        });
        releasedBedCode = tenancy.currentBed?.code ?? null;
      }
    }

    await tx.tenantDocument.deleteMany({ where: { tenantId: tenancy.tenantId } });
    await tx.onboardingChecklist.deleteMany({ where: { tenancyId } });
    await tx.tenancy.delete({ where: { id: tenancyId } });
    await tx.tenantEmployment.deleteMany({ where: { tenantId: tenancy.tenantId } });
    await tx.tenantContact.deleteMany({ where: { tenantId: tenancy.tenantId } });
    await tx.tenant.delete({ where: { id: tenancy.tenantId } });

    await recordAuditLog(tx, {
      propertyId: actor.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "TENANT_PERMANENTLY_DELETED",
      entityType: "Tenant",
      entityId: tenancy.tenantId,
      previousValues: {
        tenantCode: tenancy.tenant.tenantCode,
        fullLegalName: tenancy.tenant.fullLegalName,
        status: tenancy.status,
        releasedBedCode,
      },
      reason: reason || "Owner deleted draft / accidental entry",
    });

    return {
      deletedTenantId: tenancy.tenantId,
      deletedTenancyId: tenancyId,
      releasedBedCode,
      docPaths,
    };
  });

  const storageCleanupWarnings: string[] = [];
  for (const storagePath of txResult.docPaths) {
    try {
      await removeStoredDocumentFile(storagePath);
    } catch (err) {
      storageCleanupWarnings.push(
        err instanceof Error ? err.message : `Could not remove file ${storagePath}`
      );
    }
  }

  return {
    deletedTenantId: txResult.deletedTenantId,
    deletedTenancyId: txResult.deletedTenancyId,
    releasedBedCode: txResult.releasedBedCode,
    documentsRemoved: txResult.docPaths.length,
    storageCleanupWarnings,
  };
}
