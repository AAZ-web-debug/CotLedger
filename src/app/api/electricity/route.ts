import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { createElectricityBillSchema } from "@/lib/validation/schemas";
import { createAndConfirmElectricityBill } from "@/server/services/electricity/electricity-service";
import { utcDateToLocalDate } from "@/lib/dates/calendar";

export async function GET() {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_DASHBOARD);

    const bills = await prisma.electricityBill.findMany({
      where: { propertyId: user.propertyId },
      include: {
        allocations: {
          where: { isReversed: false },
          include: {
            tenancy: {
              include: {
                tenant: { select: { fullLegalName: true } },
                currentBed: { select: { code: true } },
              },
            },
            charge: {
              include: { allocations: { where: { isReversed: false } } },
            },
          },
        },
      },
      orderBy: { periodStart: "desc" },
    });

    return NextResponse.json({
      bills: bills.map((b) => {
        const collectedPaise = b.allocations.reduce((s, a) => {
          const paid =
            a.charge?.allocations.reduce((ps, pa) => ps + pa.amountPaise, 0) ?? 0;
          return s + paid;
        }, 0);

        const derivedStatus =
          b.status === "REVERSED"
            ? "REVERSED"
            : collectedPaise >= b.totalAmountPaise
              ? "FULLY_COLLECTED"
              : collectedPaise > 0
                ? "PARTIALLY_COLLECTED"
                : b.status;

        return {
          id: b.id,
          billNumber: b.billNumber,
          periodStart: utcDateToLocalDate(b.periodStart),
          periodEnd: utcDateToLocalDate(b.periodEnd),
          issueDate: utcDateToLocalDate(b.issueDate),
          dueDate: utcDateToLocalDate(b.dueDate),
          totalAmountPaise: b.totalAmountPaise,
          collectedPaise,
          outstandingPaise: Math.max(0, b.totalAmountPaise - collectedPaise),
          meterReading: b.meterReading,
          unitsConsumed: b.unitsConsumed,
          notes: b.notes,
          status: derivedStatus,
          providerPaid: b.providerPaid,
          providerPaidDate: b.providerPaidDate
            ? utcDateToLocalDate(b.providerPaidDate)
            : null,
          providerPaymentRef: b.providerPaymentRef,
          allocations: b.allocations.map((a) => {
            const paid =
              a.charge?.allocations.reduce((ps, pa) => ps + pa.amountPaise, 0) ?? 0;
            return {
              id: a.id,
              tenancyId: a.tenancyId,
              tenantName: a.tenancy.tenant.fullLegalName,
              bedCode: a.tenancy.currentBed?.code ?? "VACATED",
              amountPaise: a.amountPaise,
              paidPaise: paid,
              outstandingPaise: Math.max(0, a.amountPaise - paid),
              eligibilityReason: a.eligibilityReason,
              isOwnerAdjusted: a.isOwnerAdjusted,
            };
          }),
        };
      }),
    });
  } catch (error) {
    return handleRouteError(error, "electricity/get");
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = createElectricityBillSchema.parse(await req.json());
    const result = await createAndConfirmElectricityBill(prisma, user, body);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "electricity/post");
  }
}
