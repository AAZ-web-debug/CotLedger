import { assertIntegerPaise } from "@/lib/money/paise";

export interface TenantFinancialSummaryInput {
  requiredDepositPaise: number;
  depositCollectedPaise: number;
  depositDeductedPaise: number;
  depositRefundedPaise: number;
  depositAdjustedPaise: number;
  currentCycleUnpaidRentPaise: number;
  previousRentArrearsPaise: number;
  unpaidElectricityPaise: number;
  unpaidOtherChargesPaise: number;
  unappliedCreditsPaise: number;
}

export interface TenantFinancialSummary {
  requiredDepositPaise: number;
  depositCollectedPaise: number;
  pendingDepositPaise: number;
  availableDepositPaise: number;
  currentRentOutstandingPaise: number;
  previousRentArrearsPaise: number;
  totalRentOutstandingPaise: number;
  electricityOutstandingPaise: number;
  otherChargesOutstandingPaise: number;
  grossOutstandingPaise: number;
  unappliedCreditsPaise: number;
  netOutstandingBeforeDepositPaise: number;
  netRecoverableBeyondDepositPaise: number;
  potentialDepositRefundPaise: number;
}

/**
 * Authoritative per-tenant financial ledger formulas (Section 16 & 17).
 */
export function computeTenantFinancialSummary(
  input: TenantFinancialSummaryInput
): TenantFinancialSummary {
  Object.entries(input).forEach(([k, v]) => assertIntegerPaise(v, k));

  const pendingDepositPaise = Math.max(
    0,
    input.requiredDepositPaise - input.depositCollectedPaise
  );

  // Available deposit reflects actual collected deposit minus deductions/refunds + valid adjustments
  const availableDepositPaise = Math.max(
    0,
    input.depositCollectedPaise -
      input.depositDeductedPaise -
      input.depositRefundedPaise +
      input.depositAdjustedPaise
  );

  const totalRentOutstandingPaise =
    input.currentCycleUnpaidRentPaise + input.previousRentArrearsPaise;

  const grossOutstandingPaise =
    totalRentOutstandingPaise +
    input.unpaidElectricityPaise +
    input.unpaidOtherChargesPaise;

  const netOutstandingBeforeDepositPaise = Math.max(
    0,
    grossOutstandingPaise - input.unappliedCreditsPaise
  );

  const netRecoverableBeyondDepositPaise = Math.max(
    0,
    netOutstandingBeforeDepositPaise - availableDepositPaise
  );

  const potentialDepositRefundPaise = Math.max(
    0,
    availableDepositPaise - netOutstandingBeforeDepositPaise
  );

  return {
    requiredDepositPaise: input.requiredDepositPaise,
    depositCollectedPaise: input.depositCollectedPaise,
    pendingDepositPaise,
    availableDepositPaise,
    currentRentOutstandingPaise: input.currentCycleUnpaidRentPaise,
    previousRentArrearsPaise: input.previousRentArrearsPaise,
    totalRentOutstandingPaise,
    electricityOutstandingPaise: input.unpaidElectricityPaise,
    otherChargesOutstandingPaise: input.unpaidOtherChargesPaise,
    grossOutstandingPaise,
    unappliedCreditsPaise: input.unappliedCreditsPaise,
    netOutstandingBeforeDepositPaise,
    netRecoverableBeyondDepositPaise,
    potentialDepositRefundPaise,
  };
}
