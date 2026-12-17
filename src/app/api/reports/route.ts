import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { utcDateToLocalDate } from "@/lib/dates/calendar";
import { getPropertyOutstandingLedger } from "@/server/services/reports/ledger-queries";
import { resolveReportRange } from "@/server/services/reports/range";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_REPORTS);

    const range = resolveReportRange({
      preset: req.nextUrl.searchParams.get("preset"),
      from: req.nextUrl.searchParams.get("from"),
      to: req.nextUrl.searchParams.get("to"),
    });

    const [payments, charges, expenses, depositTxns, outstandingLedger, settlements, notices, beds] =
      await Promise.all([
        prisma.payment.findMany({
          where: { propertyId: user.propertyId, isReversed: false },
          include: {
            allocations: { where: { isReversed: false }, include: { charge: true } },
            depositTxns: { where: { isReversed: false } },
          },
        }),
        prisma.billingCharge.findMany({
          where: { propertyId: user.propertyId, isReversed: false },
        }),
        prisma.expense.findMany({
          where: { propertyId: user.propertyId, isReversed: false },
          orderBy: { expenseDate: "desc" },
        }),
        prisma.depositTransaction.findMany({
          where: { propertyId: user.propertyId, isReversed: false },
          include: {
            tenancy: { include: { tenant: { select: { fullLegalName: true } } } },
          },
          orderBy: { txnDate: "desc" },
        }),
        getPropertyOutstandingLedger(prisma, user.propertyId, { statusFilter: "ALL" }),
        prisma.settlement.findMany({
          where: { propertyId: user.propertyId },
          include: { tenancy: { include: { tenant: { select: { fullLegalName: true } } } } },
          orderBy: { createdAt: "desc" },
        }),
        prisma.notice.findMany({
          where: { tenancy: { propertyId: user.propertyId } },
          include: { tenancy: { include: { tenant: { select: { fullLegalName: true } }, currentBed: true } } },
          orderBy: { submissionDate: "desc" },
        }),
        prisma.bed.findMany({
          where: { propertyId: user.propertyId },
          include: { room: true },
          orderBy: [{ room: { sortOrder: "asc" } }, { sortOrder: "asc" }],
        }),
      ]);

    const inRange = (d: Date) => {
      const s = utcDateToLocalDate(d);
      return s >= range.from && s <= range.to;
    };

    // Cash-Basis Statement (Excludes security deposit inflows/refunds from operating income/expense)
    let cashRentCollectedPaise = 0;
    let cashElectricityRecoveredPaise = 0;
    let cashOtherCollectedPaise = 0;
    let cashUnappliedAdvancePaise = 0;

    for (const p of payments) {
      if (!inRange(p.paymentDate)) continue;
      const allocSum = p.allocations.reduce((s, a) => s + a.amountPaise, 0);
      const depSum = p.depositTxns.reduce((s, d) => s + Math.max(0, d.amountPaise), 0);
      for (const a of p.allocations) {
        if (a.charge.chargeType === "RENT" || a.charge.chargeType === "OPENING_RENT_ARREAR") {
          cashRentCollectedPaise += a.amountPaise;
        } else if (
          a.charge.chargeType === "ELECTRICITY" ||
          a.charge.chargeType === "OPENING_ELECTRICITY_ARREAR"
        ) {
          cashElectricityRecoveredPaise += a.amountPaise;
        } else {
          cashOtherCollectedPaise += a.amountPaise;
        }
      }
      const unallocatedOperational = Math.max(0, p.amountPaise - allocSum - depSum);
      cashUnappliedAdvancePaise += unallocatedOperational;
    }

    const totalOperationalCashInPaise =
      cashRentCollectedPaise +
      cashElectricityRecoveredPaise +
      cashOtherCollectedPaise +
      cashUnappliedAdvancePaise;

    // Accrual-Basis Statement (Charges raised during the period)
    let accruedRentBilledPaise = 0;
    let accruedElectricityBilledPaise = 0;
    let accruedOtherBilledPaise = 0;
    for (const ch of charges) {
      if (!inRange(ch.dueDate)) continue;
      if (ch.chargeType === "RENT") accruedRentBilledPaise += ch.adjustedAmountPaise;
      else if (ch.chargeType === "ELECTRICITY") accruedElectricityBilledPaise += ch.adjustedAmountPaise;
      else if (ch.chargeType === "CLEANING" || ch.chargeType === "DAMAGE" || ch.chargeType === "OTHER") {
        accruedOtherBilledPaise += ch.adjustedAmountPaise;
      }
    }

    const rangeExpenses = expenses.filter((e) => inRange(e.expenseDate));
    const totalOperatingExpensesPaise = rangeExpenses.reduce((s, e) => s + e.amountPaise, 0);

    // Deposit Liability Movement (Balance-sheet liability, separate from revenue/expense)
    let depositsCollectedInPeriodPaise = 0;
    let depositRefundsPaidInPeriodPaise = 0;
    let depositDeductionsInPeriodPaise = 0;

    for (const dt of depositTxns) {
      if (!inRange(dt.txnDate)) continue;
      if (dt.txnType === "COLLECTION" || dt.txnType === "OPENING_BALANCE") {
        depositsCollectedInPeriodPaise += dt.amountPaise;
      } else if (dt.txnType === "REFUND") {
        depositRefundsPaidInPeriodPaise += Math.abs(dt.amountPaise);
      } else if (dt.txnType === "DEDUCTION") {
        depositDeductionsInPeriodPaise += Math.abs(dt.amountPaise);
      }
    }

    return NextResponse.json({
      range,
      cashBasisStatement: {
        rentCollectedPaise: cashRentCollectedPaise,
        electricityRecoveredPaise: cashElectricityRecoveredPaise,
        otherChargesCollectedPaise: cashOtherCollectedPaise,
        advanceCreditsReceivedPaise: cashUnappliedAdvancePaise,
        totalOperatingCashReceiptsPaise: totalOperationalCashInPaise,
        totalOperatingExpensesPaise,
        cashOperatingSurplusPaise: totalOperationalCashInPaise - totalOperatingExpensesPaise,
      },
      accrualBasisStatement: {
        rentChargedPaise: accruedRentBilledPaise,
        electricityBilledPaise: accruedElectricityBilledPaise,
        otherChargesBilledPaise: accruedOtherBilledPaise,
        totalAccruedOperatingRevenuePaise:
          accruedRentBilledPaise + accruedElectricityBilledPaise + accruedOtherBilledPaise,
        totalOperatingExpensesPaise,
        accrualOperatingSurplusPaise:
          accruedRentBilledPaise +
          accruedElectricityBilledPaise +
          accruedOtherBilledPaise -
          totalOperatingExpensesPaise,
      },
      depositLiabilityReport: {
        collectedInPeriodPaise: depositsCollectedInPeriodPaise,
        deductionsInPeriodPaise: depositDeductionsInPeriodPaise,
        refundsPaidInPeriodPaise: depositRefundsPaidInPeriodPaise,
        totalDepositsCurrentlyHeldPaise: outstandingLedger.reduce(
          (s, r) => s + r.summary.availableDepositPaise,
          0
        ),
        totalPendingDepositsPaise: outstandingLedger
          .filter((r) => r.status === "ACTIVE" || r.status === "NOTICE_SERVING")
          .reduce((s, r) => s + r.summary.pendingDepositPaise, 0),
      },
      occupancySummary: {
        totalBeds: beds.length,
        occupied: beds.filter((b) => b.status === "OCCUPIED").length,
        vacant: beds.filter((b) => b.status === "VACANT").length,
        reserved: beds.filter((b) => b.status === "RESERVED").length,
        maintenance: beds.filter((b) => b.status === "UNDER_MAINTENANCE").length,
      },
      outstandingLedger,
      expenses: rangeExpenses.map((e) => ({
        ...e,
        expenseDate: utcDateToLocalDate(e.expenseDate),
      })),
      settlements: settlements.map((s) => ({
        id: s.id,
        tenantName: s.tenancy.tenant.fullLegalName,
        actualVacatingDate: utcDateToLocalDate(s.actualVacatingDate),
        status: s.status,
        settlementBalancePaise: s.settlementBalancePaise,
        actualRefundPaidPaise: s.actualRefundPaidPaise,
      })),
      notices: notices.map((n) => ({
        id: n.id,
        tenantName: n.tenancy.tenant.fullLegalName,
        bedCode: n.tenancy.currentBed?.code ?? "VACATED",
        submissionDate: utcDateToLocalDate(n.submissionDate),
        expectedVacatingDate: utcDateToLocalDate(n.expectedVacatingDate),
        status: n.status,
      })),
    });
  } catch (error) {
    return handleRouteError(error, "reports/get");
  }
}
