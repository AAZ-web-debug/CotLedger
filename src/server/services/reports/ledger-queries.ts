import { PrismaClient } from "@prisma/client";
import {
  diffCalendarDays,
  LocalDateString,
  todayIST,
  utcDateToLocalDate,
} from "@/lib/dates/calendar";
import { computeTenantFinancialSummary, TenantFinancialSummary } from "./outstanding-calculator";
import { deriveChargeStatus } from "../billing/cycle-calculator";

export interface TenantOutstandingRow {
  tenancyId: string;
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  mobileNumber: string;
  status: string;
  roomName: string;
  bedCode: string;
  joiningDate: LocalDateString;
  nextRentDueDate: LocalDateString | null;
  overdueDays: number;
  paymentStatus: "PAID" | "UPCOMING" | "DUE_TODAY" | "PARTIALLY_PAID" | "OVERDUE";
  summary: TenantFinancialSummary;
}

export async function getPropertyOutstandingLedger(
  prisma: PrismaClient,
  propertyId: string,
  options?: { statusFilter?: "ACTIVE" | "VACATED" | "ALL" }
): Promise<TenantOutstandingRow[]> {
  const today = todayIST();

  const statusWhere =
    options?.statusFilter === "VACATED"
      ? { in: ["VACATED" as const] }
      : options?.statusFilter === "ALL"
        ? { in: ["ACTIVE" as const, "NOTICE_SERVING" as const, "VACATED" as const] }
        : { in: ["ACTIVE" as const, "NOTICE_SERVING" as const] };

  const tenancies = await prisma.tenancy.findMany({
    where: {
      propertyId,
      status: statusWhere,
    },
    include: {
      tenant: true,
      currentBed: { include: { room: true } },
      occupancies: {
        orderBy: { startDate: "desc" },
        take: 1,
        include: { bed: { include: { room: true } } },
      },
      charges: {
        where: { isReversed: false },
        include: { allocations: { where: { isReversed: false } } },
        orderBy: { dueDate: "asc" },
      },
      depositTxns: {
        where: { isReversed: false },
      },
      creditEntries: true,
    },
    orderBy: { joiningDate: "asc" },
  });

  return tenancies.map((t) => {
    const bed = t.currentBed ?? t.occupancies[0]?.bed ?? null;
    let currentCycleUnpaidRentPaise = 0;
    let previousRentArrearsPaise = 0;
    let unpaidElectricityPaise = 0;
    let unpaidOtherChargesPaise = 0;
    let maxOverdueDays = 0;
    let nextRentDueDate: LocalDateString | null = null;
    let hasDueToday = false;
    let hasPartial = false;

    const rentCharges = t.charges.filter((c) => c.chargeType === "RENT");
    const latestRentCharge = rentCharges[rentCharges.length - 1];

    for (const ch of t.charges) {
      const paid = ch.allocations.reduce((s, a) => s + a.amountPaise, 0);
      const dueStr = utcDateToLocalDate(ch.dueDate);
      const derived = deriveChargeStatus({
        adjustedAmountPaise: ch.adjustedAmountPaise,
        allocatedPaise: paid,
        dueDate: dueStr,
        today,
        isReversed: ch.isReversed,
      });

      if (derived.overdueDays > maxOverdueDays) {
        maxOverdueDays = derived.overdueDays;
      }
      if (derived.status === "DUE_TODAY") hasDueToday = true;
      if (derived.status === "PARTIALLY_PAID") hasPartial = true;

      if (derived.outstandingPaise > 0 && ch.chargeType === "RENT") {
        if (!nextRentDueDate || dueStr < nextRentDueDate) {
          nextRentDueDate = dueStr;
        }
      }

      if (ch.chargeType === "RENT") {
        if (latestRentCharge && ch.id === latestRentCharge.id && dueStr >= today) {
          currentCycleUnpaidRentPaise += derived.outstandingPaise;
        } else if (latestRentCharge && ch.id === latestRentCharge.id && rentCharges.length === 1) {
          currentCycleUnpaidRentPaise += derived.outstandingPaise;
        } else {
          previousRentArrearsPaise += derived.outstandingPaise;
        }
      } else if (ch.chargeType === "OPENING_RENT_ARREAR") {
        previousRentArrearsPaise += derived.outstandingPaise;
      } else if (
        ch.chargeType === "ELECTRICITY" ||
        ch.chargeType === "OPENING_ELECTRICITY_ARREAR"
      ) {
        unpaidElectricityPaise += derived.outstandingPaise;
      } else {
        unpaidOtherChargesPaise += derived.outstandingPaise;
      }
    }

    let depositCollectedPaise = 0;
    let depositDeductedPaise = 0;
    let depositRefundedPaise = 0;
    let depositAdjustedPaise = 0;

    for (const d of t.depositTxns) {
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
      t.creditEntries.reduce((s, c) => s + c.amountPaise, 0)
    );

    const summary = computeTenantFinancialSummary({
      requiredDepositPaise: t.requiredDepositPaise,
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

    const paymentStatus: TenantOutstandingRow["paymentStatus"] =
      maxOverdueDays > 0
        ? "OVERDUE"
        : hasDueToday
          ? "DUE_TODAY"
          : hasPartial
            ? "PARTIALLY_PAID"
            : summary.grossOutstandingPaise > 0
              ? "UPCOMING"
              : "PAID";

    return {
      tenancyId: t.id,
      tenantId: t.tenantId,
      tenantCode: t.tenant.tenantCode,
      tenantName: t.tenant.fullLegalName,
      mobileNumber: t.tenant.mobileNumber,
      status: t.status,
      roomName: bed?.room.name ?? "—",
      bedCode: bed?.code ?? "VACATED",
      joiningDate: utcDateToLocalDate(t.joiningDate),
      nextRentDueDate,
      overdueDays: maxOverdueDays,
      paymentStatus,
      summary,
    };
  });
}

export async function getDashboardSnapshot(
  prisma: PrismaClient,
  propertyId: string
) {
  const today = todayIST();
  const currentMonthPrefix = today.slice(0, 7); // YYYY-MM

  const [
    property,
    beds,
    outstandingRows,
    monthPayments,
    monthExpenses,
    pendingSettlements,
    missingDocsTenants,
    openComplaints,
    failedJobs,
    recentRentCharges,
  ] = await Promise.all([
    prisma.property.findUniqueOrThrow({ where: { id: propertyId } }),
    prisma.bed.findMany({
      where: { propertyId },
      include: {
        room: true,
        currentTenancies: {
          where: { status: { in: ["ACTIVE", "NOTICE_SERVING"] } },
          include: {
            tenant: true,
            notices: {
              where: { status: { notIn: ["WITHDRAWN", "COMPLETED"] } },
              take: 1,
            },
          },
        },
        reservations: {
          where: { status: "ACTIVE" },
          take: 1,
        },
      },
      orderBy: [{ room: { sortOrder: "asc" } }, { sortOrder: "asc" }],
    }),
    getPropertyOutstandingLedger(prisma, propertyId, { statusFilter: "ALL" }),
    prisma.payment.findMany({
      where: {
        propertyId,
        isReversed: false,
      },
      include: {
        allocations: {
          where: { isReversed: false },
          include: { charge: true },
        },
        depositTxns: { where: { isReversed: false } },
      },
    }),
    prisma.expense.findMany({
      where: { propertyId, isReversed: false },
    }),
    prisma.settlement.findMany({
      where: {
        propertyId,
        status: { in: ["PENDING_OWNER_APPROVAL", "REFUND_PENDING"] },
      },
      include: { tenancy: { include: { tenant: true } } },
    }),
    prisma.tenancy.findMany({
      where: { propertyId, status: { in: ["ACTIVE", "NOTICE_SERVING"] } },
      include: {
        tenant: {
          include: {
            documents: { where: { deletedAt: null } },
          },
        },
        currentBed: true,
      },
    }),
    prisma.complaint.findMany({
      where: {
        propertyId,
        status: { in: ["OPEN", "UNDER_REVIEW", "TERMINATION_REQUESTED"] },
      },
      include: { tenancy: { include: { tenant: true } } },
    }),
    prisma.scheduledJobRun.findMany({
      where: { status: "FAILED" },
      orderBy: { startedAt: "desc" },
      take: 3,
    }),
    prisma.billingCharge.findMany({
      where: {
        propertyId,
        isReversed: false,
        chargeType: { in: ["RENT", "OPENING_RENT_ARREAR"] },
      },
      include: {
        tenancy: {
          include: {
            tenant: true,
            currentBed: true,
          },
        },
        allocations: { where: { isReversed: false } },
      },
      orderBy: { dueDate: "asc" },
    }),
  ]);

  let rentCollectedThisMonthPaise = 0;
  let electricityCollectedThisMonthPaise = 0;
  let operationalCashCollectedThisMonthPaise = 0;

  for (const p of monthPayments) {
    const pMonth = utcDateToLocalDate(p.paymentDate).slice(0, 7);
    if (pMonth !== currentMonthPrefix) continue;

    const depositPart = p.depositTxns.reduce((s, d) => s + Math.max(0, d.amountPaise), 0);
    operationalCashCollectedThisMonthPaise += p.amountPaise - depositPart;

    for (const a of p.allocations) {
      if (
        a.charge.chargeType === "RENT" ||
        a.charge.chargeType === "OPENING_RENT_ARREAR"
      ) {
        rentCollectedThisMonthPaise += a.amountPaise;
      } else if (
        a.charge.chargeType === "ELECTRICITY" ||
        a.charge.chargeType === "OPENING_ELECTRICITY_ARREAR"
      ) {
        electricityCollectedThisMonthPaise += a.amountPaise;
      }
    }
  }

  let monthlyExpensesPaise = 0;
  for (const e of monthExpenses) {
    if (utcDateToLocalDate(e.expenseDate).slice(0, 7) === currentMonthPrefix) {
      monthlyExpensesPaise += e.amountPaise;
    }
  }

  const totalPendingRentPaise = outstandingRows.reduce(
    (s, r) => s + r.summary.totalRentOutstandingPaise,
    0
  );
  const totalPendingElectricityPaise = outstandingRows.reduce(
    (s, r) => s + r.summary.electricityOutstandingPaise,
    0
  );
  const totalOutstandingDuesPaise = outstandingRows.reduce(
    (s, r) => s + r.summary.grossOutstandingPaise,
    0
  );
  const securityDepositsHeldPaise = outstandingRows.reduce(
    (s, r) => s + r.summary.availableDepositPaise,
    0
  );
  const pendingSecurityDepositsPaise = outstandingRows
    .filter((r) => r.status === "ACTIVE" || r.status === "NOTICE_SERVING")
    .reduce((s, r) => s + r.summary.pendingDepositPaise, 0);
  const netRecoverableBeyondDepositsPaise = outstandingRows.reduce(
    (s, r) => s + r.summary.netRecoverableBeyondDepositPaise,
    0
  );

  const occupiedBedCount = beds.filter((b) => b.status === "OCCUPIED").length;
  const totalBedCount = beds.length || 8;
  const occupancyRatePercent = Math.round((occupiedBedCount / totalBedCount) * 100);

  // Rent deadline tracker
  const overdueRent: Array<{
    chargeId: string;
    tenancyId: string;
    tenantName: string;
    bedCode: string;
    dueDate: LocalDateString;
    outstandingPaise: number;
    overdueDays: number;
    status: string;
    mobileNumber: string;
  }> = [];
  const dueTodayRent: typeof overdueRent = [];
  const dueNext7DaysRent: typeof overdueRent = [];
  const upcoming30DaysRent: typeof overdueRent = [];
  const recentlyPaidRent: typeof overdueRent = [];

  for (const ch of recentRentCharges) {
    const paid = ch.allocations.reduce((s, a) => s + a.amountPaise, 0);
    const dueStr = utcDateToLocalDate(ch.dueDate);
    const derived = deriveChargeStatus({
      adjustedAmountPaise: ch.adjustedAmountPaise,
      allocatedPaise: paid,
      dueDate: dueStr,
      today,
      isReversed: ch.isReversed,
    });

    const item = {
      chargeId: ch.id,
      tenancyId: ch.tenancyId,
      tenantName: ch.tenancy.tenant.fullLegalName,
      bedCode: ch.tenancy.currentBed?.code ?? "VACATED",
      dueDate: dueStr,
      outstandingPaise: derived.outstandingPaise,
      overdueDays: derived.overdueDays,
      status: derived.status,
      mobileNumber: ch.tenancy.tenant.mobileNumber,
    };

    if (derived.status === "PAID") {
      if (recentlyPaidRent.length < 6) recentlyPaidRent.push(item);
      continue;
    }

    const daysUntil = diffCalendarDays(today, dueStr);
    if (derived.overdueDays > 0) {
      overdueRent.push(item);
    } else if (daysUntil === 0) {
      dueTodayRent.push(item);
    } else if (daysUntil > 0 && daysUntil <= 7) {
      dueNext7DaysRent.push(item);
    } else if (daysUntil > 7 && daysUntil <= 30) {
      upcoming30DaysRent.push(item);
    }
  }

  // Monthly chart series (last 6 months from actual persisted records)
  const monthBuckets = new Map<
    string,
    { month: string; rentCollected: number; electricityCollected: number; expenses: number }
  >();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(
      Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - i, 1)
    );
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const label = new Intl.DateTimeFormat("en-IN", {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    }).format(d);
    monthBuckets.set(key, {
      month: label,
      rentCollected: 0,
      electricityCollected: 0,
      expenses: 0,
    });
  }

  for (const p of monthPayments) {
    const key = utcDateToLocalDate(p.paymentDate).slice(0, 7);
    const bucket = monthBuckets.get(key);
    if (!bucket) continue;
    for (const a of p.allocations) {
      if (a.charge.chargeType === "RENT" || a.charge.chargeType === "OPENING_RENT_ARREAR") {
        bucket.rentCollected += Math.round(a.amountPaise / 100);
      } else if (
        a.charge.chargeType === "ELECTRICITY" ||
        a.charge.chargeType === "OPENING_ELECTRICITY_ARREAR"
      ) {
        bucket.electricityCollected += Math.round(a.amountPaise / 100);
      }
    }
  }

  for (const e of monthExpenses) {
    const key = utcDateToLocalDate(e.expenseDate).slice(0, 7);
    const bucket = monthBuckets.get(key);
    if (bucket) {
      bucket.expenses += Math.round(e.amountPaise / 100);
    }
  }

  const chartSeries = Array.from(monthBuckets.values()).map((b) => ({
    ...b,
    surplus: b.rentCollected + b.electricityCollected - b.expenses,
  }));

  // Alerts
  const alerts: Array<{
    type: string;
    severity: "warning" | "danger" | "info";
    title: string;
    detail: string;
    href: string;
  }> = [];

  for (const r of outstandingRows.filter(
    (x) => (x.status === "ACTIVE" || x.status === "NOTICE_SERVING") && x.summary.pendingDepositPaise > 0
  )) {
    alerts.push({
      type: "PENDING_DEPOSIT",
      severity: "warning",
      title: `Pending deposit: ${r.tenantName} (${r.bedCode})`,
      detail: `Pending ₹${(r.summary.pendingDepositPaise / 100).toLocaleString("en-IN")} of required deposit`,
      href: `/tenants/${r.tenancyId}`,
    });
  }

  for (const t of missingDocsTenants) {
    const categories = new Set(t.tenant.documents.map((d) => d.category));
    const missing: string[] = [];
    if (!categories.has("PHOTOGRAPH")) missing.push("Photo");
    if (!categories.has("MASKED_AADHAAR") && !categories.has("ALT_IDENTITY_PROOF")) {
      missing.push("Identity proof");
    }
    if (!categories.has("COMPANY_ID")) missing.push("Company ID");
    if (missing.length > 0) {
      alerts.push({
        type: "MISSING_DOCS",
        severity: "info",
        title: `Missing documents: ${t.tenant.fullLegalName} (${t.currentBed?.code ?? "—"})`,
        detail: `Missing: ${missing.join(", ")}`,
        href: `/tenants/${t.id}`,
      });
    }
  }

  for (const s of pendingSettlements) {
    alerts.push({
      type: s.status,
      severity: "warning",
      title:
        s.status === "REFUND_PENDING"
          ? `Deposit refund pending: ${s.tenancy.tenant.fullLegalName}`
          : `Checkout approval needed: ${s.tenancy.tenant.fullLegalName}`,
      detail:
        s.status === "REFUND_PENDING"
          ? `Refund payable: ₹${((s.settlementBalancePaise - s.actualRefundPaidPaise) / 100).toLocaleString("en-IN")}`
          : `Vacating date: ${utcDateToLocalDate(s.actualVacatingDate)}`,
      href: `/checkout`,
    });
  }

  for (const c of openComplaints) {
    alerts.push({
      type: "COMPLAINT",
      severity: c.severity === "CRITICAL" || c.severity === "HIGH" ? "danger" : "warning",
      title: `${c.severity} complaint: ${c.tenancy.tenant.fullLegalName}`,
      detail: c.description.slice(0, 90),
      href: `/operations/complaints`,
    });
  }

  for (const job of failedJobs) {
    alerts.push({
      type: "FAILED_JOB",
      severity: "danger",
      title: `Billing job failed (${job.jobName})`,
      detail: job.errorMessage || "Check scheduled job logs",
      href: `/rent-payments`,
    });
  }

  const outstandingByTenancyId = new Map(
    outstandingRows.map((r) => [r.tenancyId, r])
  );

  return {
    property,
    today,
    kpis: {
      rentCollectedThisMonthPaise,
      electricityCollectedThisMonthPaise,
      totalPendingRentPaise,
      totalPendingElectricityPaise,
      totalOutstandingDuesPaise,
      securityDepositsHeldPaise,
      pendingSecurityDepositsPaise,
      netRecoverableBeyondDepositsPaise,
      monthlyExpensesPaise,
      monthlyOperatingSurplusPaise:
        operationalCashCollectedThisMonthPaise - monthlyExpensesPaise,
      occupancyRatePercent,
      occupiedBedCount,
      totalBedCount,
    },
    beds: beds.map((b) => {
      const activeTenancy = b.currentTenancies[0] ?? null;
      const ledger = activeTenancy
        ? outstandingByTenancyId.get(activeTenancy.id)
        : undefined;
      return {
        id: b.id,
        code: b.code,
        label: b.label,
        roomCode: b.room.code,
        roomName: b.room.name,
        status: activeTenancy?.status === "NOTICE_SERVING" ? "NOTICE_PERIOD" : b.status,
        rawBedStatus: b.status,
        tenancyId: activeTenancy?.id ?? null,
        tenantId: activeTenancy?.tenantId ?? null,
        tenantCode: activeTenancy?.tenant.tenantCode ?? null,
        tenancyStatus: activeTenancy?.status ?? null,
        tenantName: activeTenancy?.tenant.fullLegalName ?? null,
        joiningDate: activeTenancy
          ? utcDateToLocalDate(activeTenancy.joiningDate)
          : null,
        nextRentDueDate: ledger?.nextRentDueDate ?? null,
        pendingRentPaise: ledger?.summary.totalRentOutstandingPaise ?? 0,
        pendingElectricityPaise: ledger?.summary.electricityOutstandingPaise ?? 0,
        noticeStatus: activeTenancy?.notices[0]?.status ?? null,
        reservation: b.reservations[0]
          ? {
              applicantName: b.reservations[0].applicantName,
              expectedJoiningDate: utcDateToLocalDate(
                b.reservations[0].expectedJoiningDate
              ),
            }
          : null,
      };
    }),
    tracker: {
      overdueRent,
      dueTodayRent,
      dueNext7DaysRent,
      upcoming30DaysRent,
      recentlyPaidRent,
    },
    alerts,
    chartSeries,
  };
}
