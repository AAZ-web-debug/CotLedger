import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { getPropertyOutstandingLedger } from "@/server/services/reports/ledger-queries";
import { utcDateToLocalDate } from "@/lib/dates/calendar";

export async function GET() {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_DASHBOARD);

    const [ledger, transactions] = await Promise.all([
      getPropertyOutstandingLedger(prisma, user.propertyId, { statusFilter: "ALL" }),
      prisma.depositTransaction.findMany({
        where: { propertyId: user.propertyId },
        include: {
          tenancy: {
            include: {
              tenant: { select: { fullLegalName: true, tenantCode: true } },
              currentBed: { select: { code: true } },
            },
          },
        },
        orderBy: [{ txnDate: "desc" }, { createdAt: "desc" }],
        take: 100,
      }),
    ]);

    return NextResponse.json({
      summaries: ledger.map((r) => ({
        tenancyId: r.tenancyId,
        tenantName: r.tenantName,
        tenantCode: r.tenantCode,
        bedCode: r.bedCode,
        status: r.status,
        requiredDepositPaise: r.summary.requiredDepositPaise,
        depositCollectedPaise: r.summary.depositCollectedPaise,
        pendingDepositPaise: r.summary.pendingDepositPaise,
        availableDepositPaise: r.summary.availableDepositPaise,
      })),
      transactions: transactions.map((t) => ({
        id: t.id,
        tenancyId: t.tenancyId,
        tenantName: t.tenancy.tenant.fullLegalName,
        bedCode: t.tenancy.currentBed?.code ?? "VACATED",
        txnType: t.txnType,
        amountPaise: t.amountPaise,
        txnDate: utcDateToLocalDate(t.txnDate),
        paymentMethod: t.paymentMethod,
        transactionRef: t.transactionRef,
        reason: t.reason,
        isReversed: t.isReversed,
      })),
    });
  } catch (error) {
    return handleRouteError(error, "deposits/get");
  }
}
