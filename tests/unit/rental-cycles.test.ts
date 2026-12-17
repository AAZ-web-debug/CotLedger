import { describe, it, expect } from "vitest";
import {
  addCalendarMonthsWithAnchor,
  getMinimumStayCompletionDate,
  getRentalCycle,
} from "@/lib/dates/calendar";
import {
  computeMissingRentCycles,
  deriveChargeStatus,
} from "@/server/services/billing/cycle-calculator";

describe("Rental Cycle Engine (Section 36.1)", () => {
  it("handles tenant joining on the 1st of the month", () => {
    const c0 = getRentalCycle("2026-01-01", 1, 0);
    const c1 = getRentalCycle("2026-01-01", 1, 1);
    expect(c0.startInclusive).toBe("2026-01-01");
    expect(c0.endInclusiveDisplay).toBe("2026-01-31");
    expect(c0.dueDate).toBe("2026-01-01");
    expect(c1.startInclusive).toBe("2026-02-01");
    expect(c1.endInclusiveDisplay).toBe("2026-02-28");
  });

  it("handles tenant joining on the 16th (prompt canonical example)", () => {
    const c0 = getRentalCycle("2026-12-16", 16, 0);
    const c1 = getRentalCycle("2026-12-16", 16, 1);
    const c2 = getRentalCycle("2026-12-16", 16, 2);
    expect(c0.startInclusive).toBe("2026-12-16");
    expect(c0.endInclusiveDisplay).toBe("2027-01-15");
    expect(c0.dueDate).toBe("2026-12-16");
    expect(c0.totalDays).toBe(31);
    expect(c1.startInclusive).toBe("2027-01-16");
    expect(c1.endInclusiveDisplay).toBe("2027-02-15");
    expect(c2.startInclusive).toBe("2027-02-16");
    expect(c2.endInclusiveDisplay).toBe("2027-03-15");
  });

  it("handles 29th, 30th, and 31st with leap & non-leap February and restores anchor day", () => {
    // 29th in non-leap year 2026
    expect(addCalendarMonthsWithAnchor("2026-01-29", 1, 29)).toBe("2026-02-28");
    expect(addCalendarMonthsWithAnchor("2026-01-29", 2, 29)).toBe("2026-03-29");

    // 29th in leap year 2024
    expect(addCalendarMonthsWithAnchor("2024-01-29", 1, 29)).toBe("2024-02-29");
    expect(addCalendarMonthsWithAnchor("2024-01-29", 2, 29)).toBe("2024-03-29");

    // 30th
    expect(addCalendarMonthsWithAnchor("2026-01-30", 1, 30)).toBe("2026-02-28");
    expect(addCalendarMonthsWithAnchor("2026-01-30", 2, 30)).toBe("2026-03-30");

    // 31st across Jan -> Feb -> Mar -> Apr -> May (prompt example)
    expect(addCalendarMonthsWithAnchor("2026-01-31", 1, 31)).toBe("2026-02-28");
    expect(addCalendarMonthsWithAnchor("2026-01-31", 2, 31)).toBe("2026-03-31");
    expect(addCalendarMonthsWithAnchor("2026-01-31", 3, 31)).toBe("2026-04-30");
    expect(addCalendarMonthsWithAnchor("2026-01-31", 4, 31)).toBe("2026-05-31");
  });

  it("handles February in leap year for 31st anchor", () => {
    const c0 = getRentalCycle("2024-01-31", 31, 0);
    const c1 = getRentalCycle("2024-01-31", 31, 1);
    expect(c0.endExclusive).toBe("2024-02-29");
    expect(c1.startInclusive).toBe("2024-02-29");
    expect(c1.endExclusive).toBe("2024-03-31");
  });

  it("generates missing cycles without duplicating existing cycles and recovers missed runs", () => {
    const missing = computeMissingRentCycles({
      tenancyStatus: "ACTIVE",
      joiningDate: "2026-10-16",
      rentCycleAnchorDay: 16,
      billingCommencementDate: "2026-10-16",
      lastPaidCycleEndDate: null,
      actualVacatingDate: null,
      defaultMonthlyRentPaise: 200000,
      rateHistory: [],
      existingCycleIndexes: new Set([0]), // cycle 1 & 2 missed
      asOfDate: "2026-12-17",
    });

    expect(missing.map((m) => m.cycleIndex)).toEqual([1, 2]);
    expect(missing[0]?.dueDate).toBe("2026-11-16");
    expect(missing[1]?.dueDate).toBe("2026-12-16");
    expect(missing[1]?.amountPaise).toBe(200000);
  });

  it("stops billing after actual vacating date", () => {
    const missing = computeMissingRentCycles({
      tenancyStatus: "VACATED",
      joiningDate: "2026-08-16",
      rentCycleAnchorDay: 16,
      billingCommencementDate: "2026-08-16",
      lastPaidCycleEndDate: null,
      actualVacatingDate: "2026-10-20",
      defaultMonthlyRentPaise: 200000,
      rateHistory: [],
      existingCycleIndexes: new Set([0, 1]),
      asOfDate: "2026-12-17",
    });

    // Only cycle 2 (2026-10-16 to 2026-11-15) overlaps 2026-10-20; cycle 3 (2026-11-16) must NOT generate
    expect(missing.map((m) => m.cycleIndex)).toEqual([2]);
  });

  it("respects opening balance migration billing commencement & lastPaidCycleEndDate", () => {
    const missing = computeMissingRentCycles({
      tenancyStatus: "ACTIVE",
      joiningDate: "2024-03-16",
      rentCycleAnchorDay: 16,
      billingCommencementDate: "2026-11-16",
      lastPaidCycleEndDate: "2026-11-15",
      actualVacatingDate: null,
      defaultMonthlyRentPaise: 200000,
      rateHistory: [],
      existingCycleIndexes: new Set(),
      asOfDate: "2026-12-17",
    });

    // Must NOT generate 2024-2026 historical charges; starts cleanly at cycle starting 2026-11-16 and 2026-12-16
    expect(missing).toHaveLength(2);
    expect(missing[0]?.periodStart).toBe("2026-11-16");
    expect(missing[1]?.periodStart).toBe("2026-12-16");
    expect(getMinimumStayCompletionDate("2024-03-16", 6)).toBe("2024-09-16");
  });

  it("derives partial payment & overdue statuses accurately without duplicating unpaid balances", () => {
    // ₹2,000 charged, ₹1,500 paid, due date passed => OVERDUE with ₹500 outstanding
    const overduePartial = deriveChargeStatus({
      adjustedAmountPaise: 200000,
      allocatedPaise: 150000,
      dueDate: "2026-12-10",
      today: "2026-12-17",
      isReversed: false,
    });
    expect(overduePartial.status).toBe("OVERDUE");
    expect(overduePartial.outstandingPaise).toBe(50000);
    expect(overduePartial.overdueDays).toBe(7);

    // Partial payment before due date => PARTIALLY_PAID
    const currentPartial = deriveChargeStatus({
      adjustedAmountPaise: 200000,
      allocatedPaise: 150000,
      dueDate: "2026-12-20",
      today: "2026-12-17",
      isReversed: false,
    });
    expect(currentPartial.status).toBe("PARTIALLY_PAID");
    expect(currentPartial.outstandingPaise).toBe(50000);
    expect(currentPartial.overdueDays).toBe(0);
  });

  it("applies rent revisions only to cycles starting on/after effective date", () => {
    const missing = computeMissingRentCycles({
      tenancyStatus: "ACTIVE",
      joiningDate: "2026-10-16",
      rentCycleAnchorDay: 16,
      billingCommencementDate: "2026-10-16",
      lastPaidCycleEndDate: null,
      actualVacatingDate: null,
      defaultMonthlyRentPaise: 200000,
      rateHistory: [{ effectiveFrom: "2026-12-01", monthlyRentPaise: 220000 }],
      existingCycleIndexes: new Set(),
      asOfDate: "2026-12-17",
    });

    expect(missing.map((m) => m.amountPaise)).toEqual([200000, 200000, 220000]);
  });
});
