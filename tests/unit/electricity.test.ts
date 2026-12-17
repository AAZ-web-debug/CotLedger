import { describe, it, expect } from "vitest";
import {
  calculateEqualElectricityAllocation,
  findEligibleTenanciesForElectricity,
  TenancyOverlapCandidate,
} from "@/server/services/electricity/allocator";

describe("Electricity Bill Allocation (Section 36.2)", () => {
  it("divides ₹1,600 equally among 8 tenants", () => {
    const eligible = Array.from({ length: 8 }, (_, i) => ({
      tenancyId: `t-${i + 1}`,
      tenantName: `Tenant ${i + 1}`,
      bedCode: `R1-B${i + 1}`,
    }));
    const shares = calculateEqualElectricityAllocation(160000, eligible);
    expect(shares).toHaveLength(8);
    expect(shares.every((s) => s.amountPaise === 20000)).toBe(true);
    expect(shares.reduce((s, x) => s + x.amountPaise, 0)).toBe(160000);
  });

  it("divides ₹1,500 equally among 6 tenants", () => {
    const eligible = Array.from({ length: 6 }, (_, i) => ({
      tenancyId: `t-${i + 1}`,
      tenantName: `Tenant ${i + 1}`,
      bedCode: `R1-B${i + 1}`,
    }));
    const shares = calculateEqualElectricityAllocation(150000, eligible);
    expect(shares.every((s) => s.amountPaise === 25000)).toBe(true);
    expect(shares.reduce((s, x) => s + x.amountPaise, 0)).toBe(150000);
  });

  it("divides ₹1,000 among 3 tenants with exact deterministic paise rounding", () => {
    const eligible = [
      { tenancyId: "a", tenantName: "A", bedCode: "R1-B1" },
      { tenancyId: "b", tenantName: "B", bedCode: "R1-B2" },
      { tenancyId: "c", tenantName: "C", bedCode: "R1-B3" },
    ];
    const shares = calculateEqualElectricityAllocation(100000, eligible);
    expect(shares.map((s) => s.amountPaise)).toEqual([33334, 33333, 33333]);
    expect(shares.reduce((s, x) => s + x.amountPaise, 0)).toBe(100000);
  });

  it("handles mid-cycle joining, leaving, eligible vacated, and excludes drafts/upcoming/non-overlapping", () => {
    const candidates: TenancyOverlapCandidate[] = [
      {
        tenancyId: "active-full",
        tenantName: "Full Stay",
        bedCode: "R1-B1",
        status: "ACTIVE",
        joiningDate: "2026-06-01",
        actualVacatingDate: null,
      },
      {
        tenancyId: "mid-joiner",
        tenantName: "Mid Joiner",
        bedCode: "R1-B2",
        status: "ACTIVE",
        joiningDate: "2026-11-20",
        actualVacatingDate: null,
      },
      {
        tenancyId: "vacated-overlap",
        tenantName: "Vacated Mid Month",
        bedCode: "R1-B3",
        status: "VACATED",
        joiningDate: "2026-05-01",
        actualVacatingDate: "2026-11-05",
      },
      {
        tenancyId: "vacated-before",
        tenantName: "Left Before Period",
        bedCode: "R2-B1",
        status: "VACATED",
        joiningDate: "2026-01-01",
        actualVacatingDate: "2026-10-31",
      },
      {
        tenancyId: "upcoming",
        tenantName: "Upcoming",
        bedCode: "R2-B2",
        status: "UPCOMING",
        joiningDate: "2026-11-15",
        actualVacatingDate: null,
      },
    ];

    const eligible = findEligibleTenanciesForElectricity(
      candidates,
      "2026-11-01",
      "2026-11-30"
    );

    expect(eligible.map((e) => e.tenancyId)).toEqual([
      "active-full",
      "mid-joiner",
      "vacated-overlap",
    ]);

    // Equal share regardless of days stayed
    const shares = calculateEqualElectricityAllocation(150000, eligible);
    expect(shares.map((s) => s.amountPaise)).toEqual([50000, 50000, 50000]);
  });

  it("throws when there are no eligible tenants", () => {
    expect(() => calculateEqualElectricityAllocation(100000, [])).toThrow(
      /At least one eligible tenant/
    );
  });
});
