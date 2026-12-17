import {
  LocalDateString,
  diffCalendarDays,
  evaluateNoticeCompliance,
  findRentalCycleForDate,
  getMinimumStayCompletionDate,
  NoticeComplianceResult,
} from "@/lib/dates/calendar";
import { assertIntegerPaise, proratePaise } from "@/lib/money/paise";

export interface SettlementInput {
  joiningDate: LocalDateString;
  rentCycleAnchorDay: number;
  actualVacatingDate: LocalDateString;
  lastChargeableDate?: LocalDateString;
  monthlyCycleRentPaise: number;
  minimumStayMonths: number;
  notice: {
    submissionDate: LocalDateString;
    fullyCompliantDate: LocalDateString;
    earliestToleratedDate: LocalDateString;
    status?: string;
  } | null;
  availableDepositPaise: number;
  previousRentArrearsPaise: number;
  finalCycleAlreadyPaidPaise: number;
  pendingElectricityPaise: number;
  provisionalElectricityPaise?: number;
  defaultCleaningChargePaise: number;
  otherDeductionsPaise?: number;
  availableAdvanceCreditsPaise?: number;
  // Owner overrides (only permitted for OWNER role)
  waiveNoticeFullCycleRule?: boolean;
  overriddenFinalRentPaise?: number | null;
  overriddenCleaningChargePaise?: number | null;
  earlyCheckoutApproved?: boolean;
}

export interface SettlementCalculation {
  minimumStayCompletionDate: LocalDateString;
  lockInCompliant: boolean;
  finalCycleStart: LocalDateString;
  finalCycleEndExclusive: LocalDateString;
  finalCycleEndInclusive: LocalDateString;
  lastChargeableDate: LocalDateString;
  chargeableDays: number;
  totalCycleDays: number;
  noticeCompliance: NoticeComplianceResult | "OWNER_EXCEPTION";
  calculatedFinalRentPaise: number;
  effectiveFinalRentPaise: number;
  finalCycleUnpaidRentPaise: number;
  excessRentCreditPaise: number;
  previousRentArrearsPaise: number;
  pendingElectricityPaise: number;
  provisionalElectricityPaise: number;
  defaultCleaningChargePaise: number;
  effectiveCleaningChargePaise: number;
  otherDeductionsPaise: number;
  availableAdvanceCreditsPaise: number;
  eligibleCreditsPaise: number;
  totalOperationalDuesPaise: number;
  availableDepositPaise: number;
  /**
   * Positive = refund payable to tenant; Negative = additional amount recoverable from tenant.
   */
  settlementBalancePaise: number;
  refundPayablePaise: number;
  additionalRecoverablePaise: number;
}

export function calculateFinalSettlement(input: SettlementInput): SettlementCalculation {
  assertIntegerPaise(input.monthlyCycleRentPaise, "monthlyCycleRentPaise");
  assertIntegerPaise(input.availableDepositPaise, "availableDepositPaise");
  assertIntegerPaise(input.previousRentArrearsPaise, "previousRentArrearsPaise");
  assertIntegerPaise(input.finalCycleAlreadyPaidPaise, "finalCycleAlreadyPaidPaise");
  assertIntegerPaise(input.pendingElectricityPaise, "pendingElectricityPaise");
  assertIntegerPaise(input.defaultCleaningChargePaise, "defaultCleaningChargePaise");

  if (input.actualVacatingDate < input.joiningDate) {
    throw new Error("Actual vacating date cannot be earlier than joining date");
  }

  const minimumStayCompletionDate = getMinimumStayCompletionDate(
    input.joiningDate,
    input.minimumStayMonths
  );
  const lockInCompliant = input.actualVacatingDate >= minimumStayCompletionDate;

  const lastChargeableDate = input.lastChargeableDate ?? input.actualVacatingDate;
  if (lastChargeableDate < input.joiningDate) {
    throw new Error("Last chargeable date cannot be earlier than joining date");
  }

  const finalCycle = findRentalCycleForDate(
    input.joiningDate,
    input.rentCycleAnchorDay,
    lastChargeableDate
  );

  // Inclusive occupancy from cycle start through lastChargeableDate:
  // e.g. 16 Dec through 25 Dec = (25 - 16) + 1 = 10 days out of 31.
  const rawOccupiedDays = diffCalendarDays(finalCycle.startInclusive, lastChargeableDate) + 1;
  const chargeableDays = Math.max(0, Math.min(finalCycle.totalDays, rawOccupiedDays));

  const rawCompliance = evaluateNoticeCompliance(input.actualVacatingDate, input.notice);
  const noticeCompliance = input.waiveNoticeFullCycleRule ? "OWNER_EXCEPTION" : rawCompliance;

  const qualifiesForProration =
    noticeCompliance === "FULLY_COMPLIANT" ||
    noticeCompliance === "WITHIN_TOLERANCE" ||
    noticeCompliance === "OWNER_EXCEPTION";

  // CRITICAL RULE: Insufficient or absent notice replaces prorated rent with full cycle rent (never added on top).
  const calculatedFinalRentPaise = qualifiesForProration
    ? proratePaise(input.monthlyCycleRentPaise, chargeableDays, finalCycle.totalDays)
    : input.monthlyCycleRentPaise;

  const effectiveFinalRentPaise =
    input.overriddenFinalRentPaise !== undefined && input.overriddenFinalRentPaise !== null
      ? input.overriddenFinalRentPaise
      : calculatedFinalRentPaise;

  assertIntegerPaise(effectiveFinalRentPaise, "effectiveFinalRentPaise");

  // Account for rent already paid for this final cycle
  let finalCycleUnpaidRentPaise = 0;
  let excessRentCreditPaise = 0;
  if (input.finalCycleAlreadyPaidPaise > effectiveFinalRentPaise) {
    excessRentCreditPaise = input.finalCycleAlreadyPaidPaise - effectiveFinalRentPaise;
  } else {
    finalCycleUnpaidRentPaise = effectiveFinalRentPaise - input.finalCycleAlreadyPaidPaise;
  }

  const provisionalElectricityPaise = input.provisionalElectricityPaise ?? 0;
  const otherDeductionsPaise = input.otherDeductionsPaise ?? 0;
  const availableAdvanceCreditsPaise = input.availableAdvanceCreditsPaise ?? 0;

  assertIntegerPaise(provisionalElectricityPaise, "provisionalElectricityPaise");
  assertIntegerPaise(otherDeductionsPaise, "otherDeductionsPaise");
  assertIntegerPaise(availableAdvanceCreditsPaise, "availableAdvanceCreditsPaise");

  const effectiveCleaningChargePaise =
    input.overriddenCleaningChargePaise !== undefined &&
    input.overriddenCleaningChargePaise !== null
      ? input.overriddenCleaningChargePaise
      : input.defaultCleaningChargePaise;

  assertIntegerPaise(effectiveCleaningChargePaise, "effectiveCleaningChargePaise");

  const eligibleCreditsPaise = availableAdvanceCreditsPaise + excessRentCreditPaise;

  const totalOperationalDuesPaise =
    input.previousRentArrearsPaise +
    finalCycleUnpaidRentPaise +
    input.pendingElectricityPaise +
    provisionalElectricityPaise +
    effectiveCleaningChargePaise +
    otherDeductionsPaise;

  const settlementBalancePaise =
    input.availableDepositPaise + eligibleCreditsPaise - totalOperationalDuesPaise;

  return {
    minimumStayCompletionDate,
    lockInCompliant,
    finalCycleStart: finalCycle.startInclusive,
    finalCycleEndExclusive: finalCycle.endExclusive,
    finalCycleEndInclusive: finalCycle.endInclusiveDisplay,
    lastChargeableDate,
    chargeableDays,
    totalCycleDays: finalCycle.totalDays,
    noticeCompliance,
    calculatedFinalRentPaise,
    effectiveFinalRentPaise,
    finalCycleUnpaidRentPaise,
    excessRentCreditPaise,
    previousRentArrearsPaise: input.previousRentArrearsPaise,
    pendingElectricityPaise: input.pendingElectricityPaise,
    provisionalElectricityPaise,
    defaultCleaningChargePaise: input.defaultCleaningChargePaise,
    effectiveCleaningChargePaise,
    otherDeductionsPaise,
    availableAdvanceCreditsPaise,
    eligibleCreditsPaise,
    totalOperationalDuesPaise,
    availableDepositPaise: input.availableDepositPaise,
    settlementBalancePaise,
    refundPayablePaise: settlementBalancePaise > 0 ? settlementBalancePaise : 0,
    additionalRecoverablePaise: settlementBalancePaise < 0 ? Math.abs(settlementBalancePaise) : 0,
  };
}
