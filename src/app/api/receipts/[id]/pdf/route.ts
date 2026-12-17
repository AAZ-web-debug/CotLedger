import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import {
  generatePaymentReceiptPdf,
  generateSettlementStatementPdf,
} from "@/server/services/reports/pdf-service";
import { getTenancyDepositSummary } from "@/server/services/deposits/deposit-service";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_TENANTS);
    const { id } = await context.params;

    const receipt = await prisma.receipt.findUniqueOrThrow({
      where: { id },
      include: {
        property: true,
        tenancy: {
          include: {
            tenant: true,
            currentBed: { include: { room: true } },
            occupancies: {
              orderBy: { startDate: "desc" },
              take: 1,
              include: { bed: { include: { room: true } } },
            },
          },
        },
        payment: {
          include: {
            allocations: {
              include: { charge: true },
            },
          },
        },
        settlement: {
          include: { lineItems: true },
        },
      },
    });

    if (receipt.propertyId !== user.propertyId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const bed = receipt.tenancy.currentBed ?? receipt.tenancy.occupancies[0]?.bed ?? null;
    const roomAndBed = bed ? `${bed.room.name} • ${bed.code}` : "Vacated";

    if (receipt.receiptType === "FINAL_SETTLEMENT" && receipt.settlement) {
      const s = receipt.settlement;
      const pdf = await generateSettlementStatementPdf({
        propertyName: receipt.property.name,
        propertyAddress: `${receipt.property.address}, ${receipt.property.city}, ${receipt.property.state}`,
        receiptNumber: receipt.receiptNumber,
        isReversed: receipt.isReversed,
        tenantName: receipt.tenancy.tenant.fullLegalName,
        tenantCode: receipt.tenancy.tenant.tenantCode,
        bedCode: bed?.code ?? "—",
        joiningDate: receipt.tenancy.joiningDate,
        actualVacatingDate: s.actualVacatingDate,
        noticeCompliance: s.noticeCompliance,
        lockInCompliant: s.lockInCompliant,
        status: s.status,
        availableDepositPaise: s.availableDepositPaise,
        calculatedFinalRentPaise: s.calculatedFinalRentPaise,
        effectiveFinalRentPaise: s.overriddenFinalRentPaise ?? s.calculatedFinalRentPaise,
        previousRentArrearsPaise: s.previousRentArrearsPaise,
        pendingElectricityPaise: s.pendingElectricityPaise,
        provisionalElectricityPaise: s.provisionalElectricityPaise,
        effectiveCleaningPaise: s.overriddenCleaningPaise ?? s.cleaningChargePaise,
        otherDeductionsPaise: s.otherDeductionsPaise,
        eligibleCreditsPaise: s.eligibleCreditsPaise,
        settlementBalancePaise: s.settlementBalancePaise,
        actualRefundPaidPaise: s.actualRefundPaidPaise,
        refundPaidDate: s.refundPaidDate,
        refundPaymentMethod: s.refundPaymentMethod,
        refundTransactionRef: s.refundTransactionRef,
        overrideReason: s.overrideReason,
        lineItems: s.lineItems,
        generatedAt: receipt.generatedAt,
      });

      return new NextResponse(new Uint8Array(pdf), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${receipt.receiptNumber}.pdf"`,
          "Cache-Control": "no-store, private",
        },
      });
    }

    const recorder = receipt.generatedById
      ? await prisma.userProfile.findUnique({
          where: { id: receipt.generatedById },
          select: { fullName: true },
        })
      : null;

    const depositSummary =
      receipt.receiptType === "SECURITY_DEPOSIT"
        ? await getTenancyDepositSummary(
            prisma,
            receipt.tenancyId,
            receipt.tenancy.requiredDepositPaise
          )
        : undefined;

    const pdf = await generatePaymentReceiptPdf({
      propertyName: receipt.property.name,
      propertyAddress: `${receipt.property.address}, ${receipt.property.city}, ${receipt.property.state}`,
      receiptNumber: receipt.receiptNumber,
      receiptType: receipt.receiptType,
      isReversed: receipt.isReversed,
      reversedReason: receipt.reversedReason,
      tenantName: receipt.tenancy.tenant.fullLegalName,
      tenantCode: receipt.tenancy.tenant.tenantCode,
      roomAndBed,
      paymentDate: receipt.payment?.paymentDate ?? receipt.generatedAt,
      amountPaise: receipt.amountPaise,
      paymentMethod: receipt.payment?.paymentMethod ?? "—",
      transactionRef: receipt.payment?.transactionRef ?? null,
      recordedByName: recorder?.fullName ?? "Authorized Staff",
      generatedAt: receipt.generatedAt,
      allocations: (receipt.payment?.allocations ?? []).map((a) => ({
        description: a.charge.description,
        amountPaise: a.amountPaise,
      })),
      depositSummary: depositSummary
        ? {
            requiredPaise: depositSummary.requiredDepositPaise,
            receivedPaise: depositSummary.collectedPaise,
            pendingPaise: depositSummary.pendingDepositPaise,
          }
        : undefined,
    });

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${receipt.receiptNumber}.pdf"`,
        "Cache-Control": "no-store, private",
      },
    });
  } catch (error) {
    return handleRouteError(error, "receipts/pdf");
  }
}
