import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { todayIST, utcDateToLocalDate } from "@/lib/dates/calendar";
import { deriveChargeStatus } from "@/server/services/billing/cycle-calculator";

export async function GET() {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_DASHBOARD);
    const today = todayIST();

    const [charges, jobRuns, activeTenancies] = await Promise.all([
      prisma.billingCharge.findMany({
        where: { propertyId: user.propertyId },
        include: {
          tenancy: {
            include: {
              tenant: { select: { fullLegalName: true, tenantCode: true, mobileNumber: true } },
              currentBed: { select: { code: true } },
            },
          },
          allocations: { where: { isReversed: false } },
        },
        orderBy: [{ dueDate: "desc" }, { createdAt: "desc" }],
        take: 150,
      }),
      prisma.scheduledJobRun.findMany({
        orderBy: { startedAt: "desc" },
        take: 10,
      }),
      prisma.tenancy.findMany({
        where: {
          propertyId: user.propertyId,
          status: { in: ["ACTIVE", "NOTICE_SERVING"] },
        },
        include: {
          tenant: { select: { fullLegalName: true } },
          currentBed: { select: { code: true } },
          creditEntries: true,
        },
        orderBy: { joiningDate: "asc" },
      }),
    ]);

    return NextResponse.json({
      charges: charges.map((ch) => {
        const paidPaise = ch.allocations.reduce((s, a) => s + a.amountPaise, 0);
        const dueDate = utcDateToLocalDate(ch.dueDate);
        const derived = deriveChargeStatus({
          adjustedAmountPaise: ch.adjustedAmountPaise,
          allocatedPaise: paidPaise,
          dueDate,
          today,
          isReversed: ch.isReversed,
        });
        return {
          id: ch.id,
          tenancyId: ch.tenancyId,
          tenantName: ch.tenancy.tenant.fullLegalName,
          tenantCode: ch.tenancy.tenant.tenantCode,
          bedCode: ch.tenancy.currentBed?.code ?? "VACATED",
          chargeType: ch.chargeType,
          description: ch.description,
          dueDate,
          originalAmountPaise: ch.originalAmountPaise,
          adjustedAmountPaise: ch.adjustedAmountPaise,
          paidPaise,
          outstandingPaise: derived.outstandingPaise,
          overdueDays: derived.overdueDays,
          status: derived.status,
          isReversed: ch.isReversed,
        };
      }),
      jobRuns,
      activeTenancies: activeTenancies.map((t) => ({
        tenancyId: t.id,
        tenantName: t.tenant.fullLegalName,
        bedCode: t.currentBed?.code ?? "—",
        monthlyRentPaise: t.monthlyRentPaise,
        availableCreditPaise: Math.max(
          0,
          t.creditEntries.reduce((s, c) => s + c.amountPaise, 0)
        ),
      })),
    });
  } catch (error) {
    return handleRouteError(error, "billing/get");
  }
}
