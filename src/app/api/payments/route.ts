import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { recordPaymentSchema } from "@/lib/validation/schemas";
import { recordPayment } from "@/server/services/payments/payment-service";
import { utcDateToLocalDate } from "@/lib/dates/calendar";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_DASHBOARD);

    const tenancyId = req.nextUrl.searchParams.get("tenancyId") || undefined;

    const payments = await prisma.payment.findMany({
      where: {
        propertyId: user.propertyId,
        ...(tenancyId ? { tenancyId } : {}),
      },
      include: {
        tenancy: {
          include: {
            tenant: { select: { fullLegalName: true, tenantCode: true } },
            currentBed: { select: { code: true } },
          },
        },
        allocations: {
          where: { isReversed: false },
          include: { charge: { select: { description: true, chargeType: true } } },
        },
        receipts: true,
      },
      orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
      take: 150,
    });

    return NextResponse.json({
      payments: payments.map((p) => ({
        id: p.id,
        tenancyId: p.tenancyId,
        tenantName: p.tenancy.tenant.fullLegalName,
        tenantCode: p.tenancy.tenant.tenantCode,
        bedCode: p.tenancy.currentBed?.code ?? "VACATED",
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
        allocations: p.allocations.map((a) => ({
          chargeId: a.chargeId,
          description: a.charge.description,
          chargeType: a.charge.chargeType,
          amountPaise: a.amountPaise,
        })),
      })),
    });
  } catch (error) {
    return handleRouteError(error, "payments/get");
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = recordPaymentSchema.parse(await req.json());

    // Warn on duplicate transaction reference if not an idempotent retry
    let duplicateRefWarning: string | null = null;
    if (body.transactionRef && !body.idempotencyKey) {
      const existingRef = await prisma.payment.findFirst({
        where: {
          propertyId: user.propertyId,
          transactionRef: body.transactionRef,
          isReversed: false,
        },
      });
      if (existingRef) {
        duplicateRefWarning = `Note: Transaction reference "${body.transactionRef}" already exists on another payment.`;
      }
    }

    const result = await recordPayment(prisma, user, body);
    return NextResponse.json(
      { ...result, duplicateRefWarning },
      { status: result.duplicateDetected ? 200 : 201 }
    );
  } catch (error) {
    return handleRouteError(error, "payments/post");
  }
}
