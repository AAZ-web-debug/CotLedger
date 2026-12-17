import { Prisma, PrismaClient } from "@prisma/client";
import {
  localDateToUtcDate,
  todayIST,
  utcDateToLocalDate,
  LocalDateString,
} from "@/lib/dates/calendar";
import {
  computeMissingRentCycles,
  deriveChargeStatus,
} from "./cycle-calculator";
import { recordAuditLog } from "../audit/logger";
import { AuthContextUser, assertPermission, PERMISSIONS } from "@/server/authorization/permissions";

export async function recomputeChargeStatusesForTenancy(
  tx: Prisma.TransactionClient,
  tenancyId: string,
  asOfDate: LocalDateString = todayIST()
): Promise<void> {
  const charges = await tx.billingCharge.findMany({
    where: { tenancyId },
    include: {
      allocations: {
        where: { isReversed: false },
        select: { amountPaise: true },
      },
      adjustments: {
        select: { id: true },
      },
    },
  });

  for (const charge of charges) {
    const allocatedPaise = charge.allocations.reduce(
      (sum, a) => sum + a.amountPaise,
      0
    );
    const derived = deriveChargeStatus({
      adjustedAmountPaise: charge.adjustedAmountPaise,
      allocatedPaise,
      dueDate: utcDateToLocalDate(charge.dueDate),
      today: asOfDate,
      isReversed: charge.isReversed,
      wasAdjustedToZero: charge.adjustments.length > 0 && charge.adjustedAmountPaise === 0,
    });

    if (charge.status !== derived.status) {
      await tx.billingCharge.update({
        where: { id: charge.id },
        data: { status: derived.status },
      });
    }
  }
}

export interface BillingRunSummary {
  jobRunId: string;
  tenanciesProcessed: number;
  chargesCreated: number;
  asOfDate: LocalDateString;
}

export async function runRentGenerationJob(
  prisma: PrismaClient,
  options: {
    propertyId?: string;
    asOfDate?: LocalDateString;
    triggeredBy: "CRON" | "MANUAL";
    actor?: AuthContextUser;
  }
): Promise<BillingRunSummary> {
  if (options.actor) {
    assertPermission(options.actor, PERMISSIONS.GENERATE_RENT);
  }

  const asOfDate = options.asOfDate ?? todayIST();

  const jobRun = await prisma.scheduledJobRun.create({
    data: {
      jobName: "RECURRING_RENT_GENERATION",
      status: "RUNNING",
      triggeredBy: options.triggeredBy,
    },
  });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const tenancies = await tx.tenancy.findMany({
        where: {
          ...(options.propertyId ? { propertyId: options.propertyId } : {}),
          status: { in: ["ACTIVE", "NOTICE_SERVING"] },
        },
        include: {
          rateHistory: { orderBy: { effectiveFrom: "asc" } },
          charges: {
            where: { chargeType: "RENT", isReversed: false },
            select: { cycleIndex: true },
          },
        },
      });

      let chargesCreated = 0;

      for (const tenancy of tenancies) {
        const existingCycleIndexes = new Set<number>(
          tenancy.charges
            .map((c) => c.cycleIndex)
            .filter((idx): idx is number => idx !== null)
        );

        const missingCycles = computeMissingRentCycles({
          tenancyStatus: tenancy.status,
          joiningDate: utcDateToLocalDate(tenancy.joiningDate),
          rentCycleAnchorDay: tenancy.rentCycleAnchorDay,
          billingCommencementDate: utcDateToLocalDate(tenancy.billingCommencementDate),
          lastPaidCycleEndDate: tenancy.lastPaidCycleEndDate
            ? utcDateToLocalDate(tenancy.lastPaidCycleEndDate)
            : null,
          actualVacatingDate: tenancy.actualVacatingDate
            ? utcDateToLocalDate(tenancy.actualVacatingDate)
            : null,
          defaultMonthlyRentPaise: tenancy.monthlyRentPaise,
          rateHistory: tenancy.rateHistory.map((r) => ({
            effectiveFrom: utcDateToLocalDate(r.effectiveFrom),
            monthlyRentPaise: r.monthlyRentPaise,
          })),
          existingCycleIndexes,
          asOfDate,
        });

        for (const spec of missingCycles) {
          // Idempotent insert guarded by DB partial unique index (tenancyId, cycleIndex)
          const existing = await tx.billingCharge.findFirst({
            where: {
              tenancyId: tenancy.id,
              chargeType: "RENT",
              cycleIndex: spec.cycleIndex,
              isReversed: false,
            },
          });

          if (!existing) {
            const created = await tx.billingCharge.create({
              data: {
                propertyId: tenancy.propertyId,
                tenancyId: tenancy.id,
                chargeType: "RENT",
                cycleIndex: spec.cycleIndex,
                periodStart: localDateToUtcDate(spec.periodStart),
                periodEndExclusive: localDateToUtcDate(spec.periodEndExclusive),
                dueDate: localDateToUtcDate(spec.dueDate),
                originalAmountPaise: spec.amountPaise,
                adjustedAmountPaise: spec.amountPaise,
                status: spec.dueDate < asOfDate ? "OVERDUE" : spec.dueDate === asOfDate ? "DUE_TODAY" : "UNPAID",
                description: spec.description,
                createdById: options.actor?.id ?? null,
              },
            });
            chargesCreated += 1;

            await recordAuditLog(tx, {
              propertyId: tenancy.propertyId,
              actorId: options.actor?.id ?? null,
              actorRole: options.actor?.role ?? "SYSTEM_CRON",
              action: "RENT_CHARGE_GENERATED",
              entityType: "BillingCharge",
              entityId: created.id,
              newValues: {
                tenancyId: tenancy.id,
                cycleIndex: spec.cycleIndex,
                amountPaise: spec.amountPaise,
                dueDate: spec.dueDate,
              },
            });
          }
        }

        await recomputeChargeStatusesForTenancy(tx, tenancy.id, asOfDate);
      }

      return {
        tenanciesProcessed: tenancies.length,
        chargesCreated,
      };
    });

    await prisma.scheduledJobRun.update({
      where: { id: jobRun.id },
      data: {
        status: "SUCCESS",
        finishedAt: new Date(),
        tenanciesProcessed: result.tenanciesProcessed,
        chargesCreated: result.chargesCreated,
      },
    });

    return {
      jobRunId: jobRun.id,
      ...result,
      asOfDate,
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    await prisma.scheduledJobRun.update({
      where: { id: jobRun.id },
      data: {
        status: "FAILED",
        finishedAt: new Date(),
        errorMessage,
      },
    });
    throw err;
  }
}

export async function addRentalRateRevision(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: {
    tenancyId: string;
    newMonthlyRentPaise: number;
    effectiveFrom: LocalDateString;
    reason: string;
  }
) {
  if (actor.role !== "OWNER") {
    throw new Error("Only the property owner can revise a tenant's monthly rent");
  }

  return prisma.$transaction(async (tx) => {
    const tenancy = await tx.tenancy.findUniqueOrThrow({
      where: { id: input.tenancyId },
    });

    const previousRent = tenancy.monthlyRentPaise;

    const revision = await tx.rentalRateHistory.create({
      data: {
        tenancyId: tenancy.id,
        monthlyRentPaise: input.newMonthlyRentPaise,
        effectiveFrom: localDateToUtcDate(input.effectiveFrom),
        reason: input.reason,
        approvedById: actor.id,
      },
    });

    if (input.effectiveFrom <= todayIST()) {
      await tx.tenancy.update({
        where: { id: tenancy.id },
        data: { monthlyRentPaise: input.newMonthlyRentPaise },
      });
    }

    await recordAuditLog(tx, {
      propertyId: tenancy.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "RENT_RATE_REVISED",
      entityType: "Tenancy",
      entityId: tenancy.id,
      previousValues: { monthlyRentPaise: previousRent },
      newValues: {
        monthlyRentPaise: input.newMonthlyRentPaise,
        effectiveFrom: input.effectiveFrom,
      },
      reason: input.reason,
    });

    return revision;
  });
}
