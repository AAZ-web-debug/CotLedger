import { describe, it, expect } from "vitest";
import { calculateFinalSettlement } from "@/server/services/settlements/calculator";
import { computeTenantFinancialSummary } from "@/server/services/reports/outstanding-calculator";

describe("Checkout & Final Settlement Engine (Section 36.5)", () => {
  it("Mandatory Example A: Valid notice, prorated 10/31 days, ₹5,000 deposit => ₹3,804.84 refund", () => {
    const res = calculateFinalSettlement({
      joiningDate: "2026-05-16",
      rentCycleAnchorDay: 16,
      actualVacatingDate: "2026-12-25",
      monthlyCycleRentPaise: 200000,
      minimumStayMonths: 6,
      notice: {
        submissionDate: "2026-11-25",
        fullyCompliantDate: "2026-12-25",
        earliestToleratedDate: "2026-12-18",
      },
      availableDepositPaise: 500000,
      previousRentArrearsPaise: 0,
      finalCycleAlreadyPaidPaise: 0,
      pendingElectricityPaise: 30000,
      defaultCleaningChargePaise: 25000,
    });

    expect(res.noticeCompliance).toBe("FULLY_COMPLIANT");
    expect(res.lockInCompliant).toBe(true);
    expect(res.chargeableDays).toBe(10);
    expect(res.totalCycleDays).toBe(31);
    expect(res.calculatedFinalRentPaise).toBe(64516); // ₹645.16
    expect(res.settlementBalancePaise).toBe(380484); // ₹3,804.84
    expect(res.refundPayablePaise).toBe(380484);
    expect(res.additionalRecoverablePaise).toBe(0);
  });

  it("Mandatory Example B: No advance notice => full ₹2,000 final rent (no double charge) => ₹2,450 refund", () => {
    const res = calculateFinalSettlement({
      joiningDate: "2026-05-16",
      rentCycleAnchorDay: 16,
      actualVacatingDate: "2026-12-25",
      monthlyCycleRentPaise: 200000,
      minimumStayMonths: 6,
      notice: null,
      availableDepositPaise: 500000,
      previousRentArrearsPaise: 0,
      finalCycleAlreadyPaidPaise: 0,
      pendingElectricityPaise: 30000,
      defaultCleaningChargePaise: 25000,
    });

    expect(res.noticeCompliance).toBe("NO_NOTICE");
    expect(res.calculatedFinalRentPaise).toBe(200000); // ₹2,000 replaces prorated ₹645.16
    expect(res.settlementBalancePaise).toBe(245000); // ₹2,450
    expect(res.refundPayablePaise).toBe(245000);
  });

  it("Mandatory Example C: Valid notice + ₹2,000 final cycle already paid => ₹1,354.84 excess credit => ₹5,804.84 refund", () => {
    const res = calculateFinalSettlement({
      joiningDate: "2026-05-16",
      rentCycleAnchorDay: 16,
      actualVacatingDate: "2026-12-25",
      monthlyCycleRentPaise: 200000,
      minimumStayMonths: 6,
      notice: {
        submissionDate: "2026-11-25",
        fullyCompliantDate: "2026-12-25",
        earliestToleratedDate: "2026-12-18",
      },
      availableDepositPaise: 500000,
      previousRentArrearsPaise: 0,
      finalCycleAlreadyPaidPaise: 200000,
      pendingElectricityPaise: 30000,
      defaultCleaningChargePaise: 25000,
    });

    expect(res.finalCycleUnpaidRentPaise).toBe(0);
    expect(res.excessRentCreditPaise).toBe(135484);
    expect(res.settlementBalancePaise).toBe(580484); // ₹5,804.84 (> deposit!)
    expect(res.refundPayablePaise).toBe(580484);
  });

  it("Mandatory Example D: Partial ₹3,000 deposit vs ₹4,500 dues => ₹1,500 additional recoverable", () => {
    const res = calculateFinalSettlement({
      joiningDate: "2026-05-16",
      rentCycleAnchorDay: 16,
      actualVacatingDate: "2027-01-15",
      monthlyCycleRentPaise: 200000,
      minimumStayMonths: 6,
      notice: null,
      availableDepositPaise: 300000,
      previousRentArrearsPaise: 150000,
      finalCycleAlreadyPaidPaise: 0,
      pendingElectricityPaise: 75000,
      defaultCleaningChargePaise: 25000,
    });

    // Total dues = 150000 + 200000 + 75000 + 25000 = 450000 (₹4,500)
    expect(res.totalOperationalDuesPaise).toBe(450000);
    expect(res.settlementBalancePaise).toBe(-150000);
    expect(res.refundPayablePaise).toBe(0);
    expect(res.additionalRecoverablePaise).toBe(150000);
  });

  it("supports zero deposit, damage deductions, advance credits, and owner overrides without automatic forfeiture", () => {
    const res = calculateFinalSettlement({
      joiningDate: "2026-10-16", // < 6 months -> lock-in not met
      rentCycleAnchorDay: 16,
      actualVacatingDate: "2026-12-25",
      monthlyCycleRentPaise: 200000,
      minimumStayMonths: 6,
      notice: null,
      availableDepositPaise: 0,
      previousRentArrearsPaise: 200000,
      finalCycleAlreadyPaidPaise: 100000, // partial final cycle paid
      pendingElectricityPaise: 20000,
      provisionalElectricityPaise: 10000,
      defaultCleaningChargePaise: 25000,
      otherDeductionsPaise: 50000,
      availableAdvanceCreditsPaise: 50000,
      waiveNoticeFullCycleRule: true,
      overriddenCleaningChargePaise: 0,
    });

    expect(res.lockInCompliant).toBe(false);
    expect(res.noticeCompliance).toBe("OWNER_EXCEPTION");
    expect(res.calculatedFinalRentPaise).toBe(64516);
    expect(res.effectiveCleaningChargePaise).toBe(0);
    // Final cycle unpaid: max(0, 64516 - 100000) = 0, excess rent credit = 35484
    expect(res.excessRentCreditPaise).toBe(35484);
    expect(res.eligibleCreditsPaise).toBe(85484); // 50000 + 35484
    // Dues: 200000 + 0 + 20000 + 10000 + 0 + 50000 = 280000
    expect(res.totalOperationalDuesPaise).toBe(280000);
    // Balance: 0 + 85484 - 280000 = -194516
    expect(res.additionalRecoverablePaise).toBe(194516);
  });

  it("calculates tenant financial summary with partial deposit accurately", () => {
    const summary = computeTenantFinancialSummary({
      requiredDepositPaise: 500000,
      depositCollectedPaise: 300000,
      depositDeductedPaise: 0,
      depositRefundedPaise: 0,
      depositAdjustedPaise: 0,
      currentCycleUnpaidRentPaise: 200000,
      previousRentArrearsPaise: 200000,
      unpaidElectricityPaise: 50000,
      unpaidOtherChargesPaise: 0,
      unappliedCreditsPaise: 0,
    });

    // Prompt Section 17 example: ₹4,000 rent + ₹500 electricity = ₹4,500 gross; ₹3,000 deposit => ₹1,500 recoverable
    expect(summary.pendingDepositPaise).toBe(200000);
    expect(summary.availableDepositPaise).toBe(300000);
    expect(summary.grossOutstandingPaise).toBe(450000);
    expect(summary.netRecoverableBeyondDepositPaise).toBe(150000);
    expect(summary.potentialDepositRefundPaise).toBe(0);
  });
});
