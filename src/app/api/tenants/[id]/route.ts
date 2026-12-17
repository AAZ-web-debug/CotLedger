import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import {
  assertPermission,
  hasPermission,
  PERMISSIONS,
} from "@/server/authorization/permissions";
import { utcDateToLocalDate } from "@/lib/dates/calendar";
import { computeTenantFinancialSummary } from "@/server/services/reports/outstanding-calculator";
import { deriveChargeStatus } from "@/server/services/billing/cycle-calculator";
import { todayIST } from "@/lib/dates/calendar";
import { recordAuditLog } from "@/server/services/audit/logger";
import { isSensitiveDocumentCategory } from "@/server/services/documents/storage-service";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_TENANTS);
    const { id } = await context.params;
    const today = todayIST();

    const tenancy = await prisma.tenancy.findUniqueOrThrow({
      where: { id },
      include: {
        tenant: {
          include: {
            employment: true,
            contacts: true,
            documents: {
              where: { deletedAt: null },
              orderBy: { createdAt: "desc" },
            },
          },
        },
        policyVersion: true,
        currentBed: { include: { room: true } },
        occupancies: {
          include: { bed: { include: { room: true } } },
          orderBy: { startDate: "desc" },
        },
        checklist: true,
        charges: {
          include: {
            allocations: { where: { isReversed: false } },
            adjustments: true,
          },
          orderBy: { dueDate: "desc" },
        },
        payments: {
          include: {
            allocations: { where: { isReversed: false }, include: { charge: true } },
            receipts: true,
          },
          orderBy: { paymentDate: "desc" },
        },
        depositTxns: {
          orderBy: { txnDate: "desc" },
        },
        creditEntries: {
          orderBy: { createdAt: "desc" },
        },
        notices: {
          orderBy: { createdAt: "desc" },
        },
        settlements: {
          include: { lineItems: true, receipts: true },
          orderBy: { createdAt: "desc" },
        },
        complaints: {
          orderBy: { complaintDate: "desc" },
        },
        openingBalance: true,
      },
    });

    if (tenancy.propertyId !== user.propertyId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const canViewSensitiveDocs = hasPermission(user, PERMISSIONS.VIEW_SENSITIVE_DOCUMENTS);

    let totalRentChargedPaise = 0;
    let totalRentPaidPaise = 0;
    let totalElectricityChargedPaise = 0;
    let totalElectricityPaidPaise = 0;
    let currentCycleUnpaidRentPaise = 0;
    let previousRentArrearsPaise = 0;
    let unpaidElectricityPaise = 0;
    let unpaidOtherChargesPaise = 0;
    let nextRentDueDate: string | null = null;

    const nonReversedRent = tenancy.charges
      .filter((c) => !c.isReversed && c.chargeType === "RENT")
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
    const latestRentId = nonReversedRent[nonReversedRent.length - 1]?.id;

    const enrichedCharges = tenancy.charges.map((ch) => {
      const paid = ch.allocations.reduce((s, a) => s + a.amountPaise, 0);
      const dueStr = utcDateToLocalDate(ch.dueDate);
      const derived = deriveChargeStatus({
        adjustedAmountPaise: ch.adjustedAmountPaise,
        allocatedPaise: paid,
        dueDate: dueStr,
        today,
        isReversed: ch.isReversed,
      });

      if (!ch.isReversed) {
        if (ch.chargeType === "RENT" || ch.chargeType === "OPENING_RENT_ARREAR") {
          totalRentChargedPaise += ch.adjustedAmountPaise;
          totalRentPaidPaise += paid;
          if (derived.outstandingPaise > 0 && ch.chargeType === "RENT") {
            if (!nextRentDueDate || dueStr < nextRentDueDate) {
              nextRentDueDate = dueStr;
            }
          }
          if (ch.id === latestRentId && dueStr >= today) {
            currentCycleUnpaidRentPaise += derived.outstandingPaise;
          } else {
            previousRentArrearsPaise += derived.outstandingPaise;
          }
        } else if (
          ch.chargeType === "ELECTRICITY" ||
          ch.chargeType === "OPENING_ELECTRICITY_ARREAR"
        ) {
          totalElectricityChargedPaise += ch.adjustedAmountPaise;
          totalElectricityPaidPaise += paid;
          unpaidElectricityPaise += derived.outstandingPaise;
        } else {
          unpaidOtherChargesPaise += derived.outstandingPaise;
        }
      }

      return {
        id: ch.id,
        chargeType: ch.chargeType,
        description: ch.description,
        dueDate: dueStr,
        periodStart: ch.periodStart ? utcDateToLocalDate(ch.periodStart) : null,
        periodEndExclusive: ch.periodEndExclusive
          ? utcDateToLocalDate(ch.periodEndExclusive)
          : null,
        originalAmountPaise: ch.originalAmountPaise,
        adjustedAmountPaise: ch.adjustedAmountPaise,
        paidPaise: paid,
        outstandingPaise: derived.outstandingPaise,
        overdueDays: derived.overdueDays,
        status: derived.status,
        isReversed: ch.isReversed,
      };
    });

    let depositCollectedPaise = 0;
    let depositDeductedPaise = 0;
    let depositRefundedPaise = 0;
    let depositAdjustedPaise = 0;

    for (const d of tenancy.depositTxns) {
      if (d.isReversed) continue;
      if (d.txnType === "COLLECTION" || d.txnType === "OPENING_BALANCE") {
        depositCollectedPaise += d.amountPaise;
      } else if (d.txnType === "DEDUCTION") {
        depositDeductedPaise += Math.abs(d.amountPaise);
      } else if (d.txnType === "REFUND") {
        depositRefundedPaise += Math.abs(d.amountPaise);
      } else if (d.txnType === "ADJUSTMENT") {
        depositAdjustedPaise += d.amountPaise;
      }
    }

    const unappliedCreditsPaise = Math.max(
      0,
      tenancy.creditEntries.reduce((s, c) => s + c.amountPaise, 0)
    );

    const financialSummary = computeTenantFinancialSummary({
      requiredDepositPaise: tenancy.requiredDepositPaise,
      depositCollectedPaise,
      depositDeductedPaise,
      depositRefundedPaise,
      depositAdjustedPaise,
      currentCycleUnpaidRentPaise,
      previousRentArrearsPaise,
      unpaidElectricityPaise,
      unpaidOtherChargesPaise,
      unappliedCreditsPaise,
    });

    const auditHistory = await prisma.auditLog.findMany({
      where: {
        propertyId: user.propertyId,
        entityId: { in: [tenancy.id, tenancy.tenantId] },
      },
      include: { actor: { select: { fullName: true } } },
      orderBy: { createdAt: "desc" },
      take: 40,
    });

    return NextResponse.json({
      tenancy: {
        id: tenancy.id,
        status: tenancy.status,
        joiningDate: utcDateToLocalDate(tenancy.joiningDate),
        rentCycleAnchorDay: tenancy.rentCycleAnchorDay,
        monthlyRentPaise: tenancy.monthlyRentPaise,
        requiredDepositPaise: tenancy.requiredDepositPaise,
        minimumStayCompletionDate: utcDateToLocalDate(tenancy.minimumStayCompletionDate),
        billingCommencementDate: utcDateToLocalDate(tenancy.billingCommencementDate),
        expectedVacatingDate: tenancy.expectedVacatingDate
          ? utcDateToLocalDate(tenancy.expectedVacatingDate)
          : null,
        actualVacatingDate: tenancy.actualVacatingDate
          ? utcDateToLocalDate(tenancy.actualVacatingDate)
          : null,
        nextRentDueDate,
        termsAcknowledgedAt: tenancy.termsAcknowledgedAt,
        termsAckMethod: tenancy.termsAckMethod,
        policyVersion: tenancy.policyVersion,
        currentBed: tenancy.currentBed,
      },
      tenant: tenancy.tenant,
      documents: tenancy.tenant.documents.map((d) => ({
        id: d.id,
        category: d.category,
        originalFileName: d.originalFileName,
        mimeType: d.mimeType,
        fileSizeBytes: d.fileSizeBytes,
        maskedReference: d.maskedReference,
        verificationStatus: d.verificationStatus,
        createdAt: d.createdAt,
        canAccess: !isSensitiveDocumentCategory(d.category) || canViewSensitiveDocs,
      })),
      checklist: tenancy.checklist,
      occupancies: tenancy.occupancies.map((o) => ({
        id: o.id,
        bedCode: o.bed.code,
        roomName: o.bed.room.name,
        startDate: utcDateToLocalDate(o.startDate),
        endDate: o.endDate ? utcDateToLocalDate(o.endDate) : null,
        transferReason: o.transferReason,
      })),
      financialOverview: {
        ...financialSummary,
        totalRentChargedPaise,
        totalRentPaidPaise,
        totalElectricityChargedPaise,
        totalElectricityPaidPaise,
      },
      charges: enrichedCharges,
      payments: tenancy.payments.map((p) => ({
        id: p.id,
        paymentCategory: p.paymentCategory,
        amountPaise: p.amountPaise,
        paymentDate: utcDateToLocalDate(p.paymentDate),
        paymentMethod: p.paymentMethod,
        transactionRef: p.transactionRef,
        notes: p.notes,
        isReversed: p.isReversed,
        reversalReason: p.reversalReason,
        receiptId: p.receipts[0]?.id ?? null,
        receiptNumber: p.receipts[0]?.receiptNumber ?? null,
      })),
      depositTxns: tenancy.depositTxns.map((d) => ({
        id: d.id,
        txnType: d.txnType,
        amountPaise: d.amountPaise,
        txnDate: utcDateToLocalDate(d.txnDate),
        paymentMethod: d.paymentMethod,
        transactionRef: d.transactionRef,
        reason: d.reason,
        isReversed: d.isReversed,
      })),
      notices: tenancy.notices.map((n) => ({
        id: n.id,
        submissionDate: utcDateToLocalDate(n.submissionDate),
        expectedVacatingDate: utcDateToLocalDate(n.expectedVacatingDate),
        fullyCompliantDate: utcDateToLocalDate(n.fullyCompliantDate),
        earliestToleratedDate: utcDateToLocalDate(n.earliestToleratedDate),
        actualVacatingDate: n.actualVacatingDate
          ? utcDateToLocalDate(n.actualVacatingDate)
          : null,
        status: n.status,
        notes: n.notes,
      })),
      settlements: tenancy.settlements,
      complaints: tenancy.complaints.map((c) => ({
        ...c,
        complaintDate: utcDateToLocalDate(c.complaintDate),
      })),
      auditHistory,
    });
  } catch (error) {
    return handleRouteError(error, "tenants/[id]/get");
  }
}

const patchTenantSchema = z.object({
  fullLegalName: z.string().trim().min(2).max(120).optional(),
  preferredName: z.string().trim().max(80).optional().nullable(),
  mobileNumber: z.string().trim().min(10).max(20).optional(),
  altMobileNumber: z.string().trim().max(20).optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal("")),
  permanentAddress: z.string().trim().min(4).max(400).optional(),
  hometown: z.string().trim().max(100).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  state: z.string().trim().max(100).optional().nullable(),
  occupation: z.string().trim().max(120).optional().nullable(),
  personalNotes: z.string().trim().max(1000).optional().nullable(),
  companyName: z.string().trim().max(160).optional().nullable(),
  employeeId: z.string().trim().max(80).optional().nullable(),
  designation: z.string().trim().max(120).optional().nullable(),
  isArchived: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.EDIT_TENANT);
    const { id } = await context.params;
    const body = patchTenantSchema.parse(await req.json());

    const updated = await prisma.$transaction(async (tx) => {
      const tenancy = await tx.tenancy.findUniqueOrThrow({
        where: { id },
        include: { tenant: true },
      });
      if (tenancy.propertyId !== user.propertyId) {
        throw new Error("Cross-property access forbidden");
      }

      const tenant = await tx.tenant.update({
        where: { id: tenancy.tenantId },
        data: {
          ...(body.fullLegalName ? { fullLegalName: body.fullLegalName } : {}),
          ...(body.preferredName !== undefined ? { preferredName: body.preferredName } : {}),
          ...(body.mobileNumber ? { mobileNumber: body.mobileNumber } : {}),
          ...(body.altMobileNumber !== undefined ? { altMobileNumber: body.altMobileNumber } : {}),
          ...(body.email !== undefined ? { email: body.email || null } : {}),
          ...(body.permanentAddress ? { permanentAddress: body.permanentAddress } : {}),
          ...(body.hometown !== undefined ? { hometown: body.hometown } : {}),
          ...(body.city !== undefined ? { city: body.city } : {}),
          ...(body.state !== undefined ? { state: body.state } : {}),
          ...(body.occupation !== undefined ? { occupation: body.occupation } : {}),
          ...(body.personalNotes !== undefined ? { personalNotes: body.personalNotes } : {}),
          ...(body.isArchived !== undefined ? { isArchived: body.isArchived } : {}),
        },
      });

      if (
        body.companyName !== undefined ||
        body.employeeId !== undefined ||
        body.designation !== undefined
      ) {
        await tx.tenantEmployment.upsert({
          where: { tenantId: tenancy.tenantId },
          update: {
            ...(body.companyName !== undefined ? { companyName: body.companyName } : {}),
            ...(body.employeeId !== undefined ? { employeeId: body.employeeId } : {}),
            ...(body.designation !== undefined ? { designation: body.designation } : {}),
          },
          create: {
            tenantId: tenancy.tenantId,
            companyName: body.companyName ?? null,
            employeeId: body.employeeId ?? null,
            designation: body.designation ?? null,
          },
        });
      }

      await recordAuditLog(tx, {
        propertyId: user.propertyId,
        actorId: user.id,
        actorRole: user.role,
        action: "TENANT_UPDATED",
        entityType: "Tenant",
        entityId: tenant.id,
        newValues: body,
      });

      return tenant;
    });

    return NextResponse.json({ tenant: updated });
  } catch (error) {
    return handleRouteError(error, "tenants/[id]/patch");
  }
}
