import { LocalDateString } from "@/lib/dates/calendar";
import { splitEquallyDeterministic, assertIntegerPaise } from "@/lib/money/paise";

export interface TenancyOverlapCandidate {
  tenancyId: string;
  tenantName: string;
  bedCode: string;
  status: "DRAFT" | "UPCOMING" | "ACTIVE" | "NOTICE_SERVING" | "VACATED";
  joiningDate: LocalDateString;
  actualVacatingDate: LocalDateString | null;
}

export interface ElectricityShare {
  tenancyId: string;
  tenantName: string;
  bedCode: string;
  amountPaise: number;
  eligibilityReason: string;
}

/**
 * Default policy: any non-draft/non-upcoming tenancy overlapping [periodStart, periodEnd]
 * receives an equal share regardless of exact days stayed during the period.
 */
export function findEligibleTenanciesForElectricity(
  candidates: TenancyOverlapCandidate[],
  periodStart: LocalDateString,
  periodEnd: LocalDateString
): TenancyOverlapCandidate[] {
  if (periodEnd < periodStart) {
    throw new Error("Electricity billing period end date cannot be before start date");
  }

  return candidates.filter((c) => {
    if (c.status === "DRAFT" || c.status === "UPCOMING") {
      return false;
    }
    const joinedBeforeOrOnEnd = c.joiningDate <= periodEnd;
    const activeThroughOrAfterStart =
      c.actualVacatingDate === null || c.actualVacatingDate >= periodStart;
    return joinedBeforeOrOnEnd && activeThroughOrAfterStart;
  });
}

export function calculateEqualElectricityAllocation(
  totalAmountPaise: number,
  eligibleTenancies: Array<{
    tenancyId: string;
    tenantName: string;
    bedCode: string;
    eligibilityReason?: string;
  }>
): ElectricityShare[] {
  assertIntegerPaise(totalAmountPaise, "calculateEqualElectricityAllocation.totalAmountPaise");
  if (totalAmountPaise <= 0) {
    throw new Error("Electricity bill total amount must be greater than zero");
  }
  if (eligibleTenancies.length === 0) {
    throw new Error("At least one eligible tenant is required to allocate an electricity bill");
  }

  // Deterministic ordering by bedCode then tenancyId so remainder paise assignment is reproducible
  const ordered = [...eligibleTenancies].sort((a, b) => {
    const bedCmp = a.bedCode.localeCompare(b.bedCode);
    return bedCmp !== 0 ? bedCmp : a.tenancyId.localeCompare(b.tenancyId);
  });

  const shares = splitEquallyDeterministic(totalAmountPaise, ordered.length);

  return ordered.map((t, index) => ({
    tenancyId: t.tenancyId,
    tenantName: t.tenantName,
    bedCode: t.bedCode,
    amountPaise: shares[index]!,
    eligibilityReason: t.eligibilityReason ?? "Overlapping tenancy in billing period",
  }));
}
