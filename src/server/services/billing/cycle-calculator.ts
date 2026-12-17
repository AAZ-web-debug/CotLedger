import {
  LocalDateString,
  diffCalendarDays,
  getRentalCycle,
  RentalCycleWindow,
} from "@/lib/dates/calendar";

export interface RateRevisionPoint {
  effectiveFrom: LocalDateString;
  monthlyRentPaise: number;
}

export interface CycleGenerationInput {
  tenancyStatus: "DRAFT" | "UPCOMING" | "ACTIVE" | "NOTICE_SERVING" | "VACATED";
  joiningDate: LocalDateString;
  rentCycleAnchorDay: number;
  billingCommencementDate: LocalDateString;
  lastPaidCycleEndDate: LocalDateString | null;
  actualVacatingDate: LocalDateString | null;
  defaultMonthlyRentPaise: number;
  rateHistory: RateRevisionPoint[];
  existingCycleIndexes: Set<number>;
  asOfDate: LocalDateString;
}

export interface GeneratedCycleChargeSpec {
  cycleIndex: number;
  periodStart: LocalDateString;
  periodEndExclusive: LocalDateString;
  periodEndInclusive: LocalDateString;
  dueDate: LocalDateString;
  totalDays: number;
  amountPaise: number;
  description: string;
}

/**
 * Resolves the effective monthly rent for a given cycle start date from rate history.
 * Existing generated charges are not altered when a future rate revision takes effect.
 */
export function resolveMonthlyRentForDate(
  targetDate: LocalDateString,
  defaultMonthlyRentPaise: number,
  rateHistory: RateRevisionPoint[]
): number {
  if (rateHistory.length === 0) return defaultMonthlyRentPaise;
  const sorted = [...rateHistory].sort((a, b) =>
    a.effectiveFrom.localeCompare(b.effectiveFrom)
  );
  let resolved = defaultMonthlyRentPaise;
  for (const rev of sorted) {
    if (rev.effectiveFrom <= targetDate) {
      resolved = rev.monthlyRentPaise;
    } else {
      break;
    }
  }
  return resolved;
}

/**
 * Deterministically computes all missing rent cycle charges for a tenancy up to `asOfDate`.
 * - Stops at actualVacatingDate when set.
 * - Skips cycles already covered by `lastPaidCycleEndDate` (for migrated opening balances).
 * - Skips cycles before `billingCommencementDate`.
 * - Never duplicates `existingCycleIndexes`.
 */
export function computeMissingRentCycles(
  input: CycleGenerationInput
): GeneratedCycleChargeSpec[] {
  if (input.tenancyStatus === "DRAFT" || input.tenancyStatus === "UPCOMING") {
    return [];
  }

  const cutoffDate =
    input.actualVacatingDate && input.actualVacatingDate < input.asOfDate
      ? input.actualVacatingDate
      : input.asOfDate;

  if (cutoffDate < input.joiningDate) {
    return [];
  }

  const missing: GeneratedCycleChargeSpec[] = [];
  let cycleIndex = 0;

  // Hard safety guard (max 2400 months = 200 years) against malformed input
  while (cycleIndex < 2400) {
    const cycle: RentalCycleWindow = getRentalCycle(
      input.joiningDate,
      input.rentCycleAnchorDay,
      cycleIndex
    );

    if (cycle.startInclusive > cutoffDate) {
      break;
    }

    // If tenancy already vacated before this cycle started, do not generate
    if (input.actualVacatingDate && cycle.startInclusive > input.actualVacatingDate) {
      break;
    }

    const coveredByMigration =
      input.lastPaidCycleEndDate !== null &&
      cycle.endInclusiveDisplay <= input.lastPaidCycleEndDate;

    const beforeCommencement = cycle.endInclusiveDisplay < input.billingCommencementDate;

    if (!coveredByMigration && !beforeCommencement && !input.existingCycleIndexes.has(cycleIndex)) {
      const amountPaise = resolveMonthlyRentForDate(
        cycle.startInclusive,
        input.defaultMonthlyRentPaise,
        input.rateHistory
      );

      missing.push({
        cycleIndex,
        periodStart: cycle.startInclusive,
        periodEndExclusive: cycle.endExclusive,
        periodEndInclusive: cycle.endInclusiveDisplay,
        dueDate: cycle.dueDate,
        totalDays: cycle.totalDays,
        amountPaise,
        description: `Monthly rent (${cycle.startInclusive} to ${cycle.endInclusiveDisplay})`,
      });
    }

    cycleIndex += 1;
  }

  return missing;
}

export type ComputedChargeStatus =
  | "UPCOMING"
  | "DUE_TODAY"
  | "UNPAID"
  | "PARTIALLY_PAID"
  | "PAID"
  | "OVERDUE"
  | "ADJUSTED"
  | "REVERSED";

export function deriveChargeStatus(params: {
  adjustedAmountPaise: number;
  allocatedPaise: number;
  dueDate: LocalDateString;
  today: LocalDateString;
  isReversed: boolean;
  wasAdjustedToZero?: boolean;
}): {
  status: ComputedChargeStatus;
  outstandingPaise: number;
  overdueDays: number;
} {
  if (params.isReversed) {
    return { status: "REVERSED", outstandingPaise: 0, overdueDays: 0 };
  }

  const outstandingPaise = Math.max(0, params.adjustedAmountPaise - params.allocatedPaise);

  if (outstandingPaise === 0) {
    if (params.adjustedAmountPaise === 0 && params.wasAdjustedToZero) {
      return { status: "ADJUSTED", outstandingPaise: 0, overdueDays: 0 };
    }
    return { status: "PAID", outstandingPaise: 0, overdueDays: 0 };
  }

  if (params.dueDate < params.today) {
    return {
      status: "OVERDUE",
      outstandingPaise,
      overdueDays: diffCalendarDays(params.dueDate, params.today),
    };
  }

  if (params.allocatedPaise > 0) {
    return { status: "PARTIALLY_PAID", outstandingPaise, overdueDays: 0 };
  }

  if (params.dueDate === params.today) {
    return { status: "DUE_TODAY", outstandingPaise, overdueDays: 0 };
  }

  return { status: "UPCOMING", outstandingPaise, overdueDays: 0 };
}
