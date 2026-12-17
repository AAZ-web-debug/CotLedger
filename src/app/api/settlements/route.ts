import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { settleCheckoutSchema } from "@/lib/validation/schemas";
import { createOrFinalizeSettlement } from "@/server/services/settlements/settlement-service";
import { utcDateToLocalDate } from "@/lib/dates/calendar";

export async function GET() {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_TENANTS);

    const settlements = await prisma.settlement.findMany({
      where: { propertyId: user.propertyId },
      include: {
        tenancy: {
          include: {
            tenant: { select: { fullLegalName: true, tenantCode: true, mobileNumber: true } },
            occupancies: {
              orderBy: { startDate: "desc" },
              take: 1,
              include: { bed: { select: { code: true } } },
            },
          },
        },
        lineItems: true,
        receipts: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      settlements: settlements.map((s) => ({
        id: s.id,
        tenancyId: s.tenancyId,
        tenantName: s.tenancy.tenant.fullLegalName,
        tenantCode: s.tenancy.tenant.tenantCode,
        bedCode: s.tenancy.occupancies[0]?.bed.code ?? "—",
        actualVacatingDate: utcDateToLocalDate(s.actualVacatingDate),
        lastChargeableDate: utcDateToLocalDate(s.lastChargeableDate),
        chargeableDays: s.chargeableDays,
        totalCycleDays: s.totalCycleDays,
        noticeCompliance: s.noticeCompliance,
        lockInCompliant: s.lockInCompliant,
        earlyCheckoutApproved: s.earlyCheckoutApproved,
        status: s.status,
        availableDepositPaise: s.availableDepositPaise,
        calculatedFinalRentPaise: s.calculatedFinalRentPaise,
        overriddenFinalRentPaise: s.overriddenFinalRentPaise,
        previousRentArrearsPaise: s.previousRentArrearsPaise,
        pendingElectricityPaise: s.pendingElectricityPaise,
        provisionalElectricityPaise: s.provisionalElectricityPaise,
        cleaningChargePaise: s.cleaningChargePaise,
        overriddenCleaningPaise: s.overriddenCleaningPaise,
        otherDeductionsPaise: s.otherDeductionsPaise,
        eligibleCreditsPaise: s.eligibleCreditsPaise,
        settlementBalancePaise: s.settlementBalancePaise,
        actualRefundPaidPaise: s.actualRefundPaidPaise,
        refundPaidDate: s.refundPaidDate ? utcDateToLocalDate(s.refundPaidDate) : null,
        refundPaymentMethod: s.refundPaymentMethod,
        refundTransactionRef: s.refundTransactionRef,
        overrideReason: s.overrideReason,
        earlyCheckoutReason: s.earlyCheckoutReason,
        receiptId: s.receipts[0]?.id ?? null,
        receiptNumber: s.receipts[0]?.receiptNumber ?? null,
        lineItems: s.lineItems,
      })),
    });
  } catch (error) {
    return handleRouteError(error, "settlements/get");
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = settleCheckoutSchema.parse(await req.json());
    const settlement = await createOrFinalizeSettlement(prisma, user, body);
    return NextResponse.json({ settlement }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "settlements/post");
  }
}
