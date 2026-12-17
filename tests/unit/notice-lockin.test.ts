import { describe, it, expect } from "vitest";
import {
  calculateNoticeDates,
  evaluateNoticeCompliance,
  getMinimumStayCompletionDate,
} from "@/lib/dates/calendar";

describe("Notice Period & Lock-in Rules (Section 36.3 & 36.4)", () => {
  it("calculates 1 calendar month + 7 day tolerance (Dec 1 -> Jan 1 -> Dec 25)", () => {
    const win = calculateNoticeDates("2026-12-01", 1, 7);
    expect(win.fullyCompliantDate).toBe("2027-01-01");
    expect(win.earliestToleratedDate).toBe("2026-12-25");

    expect(evaluateNoticeCompliance("2027-01-01", { submissionDate: "2026-12-01", ...win })).toBe(
      "FULLY_COMPLIANT"
    );
    expect(evaluateNoticeCompliance("2026-12-25", { submissionDate: "2026-12-01", ...win })).toBe(
      "WITHIN_TOLERANCE"
    );
    expect(evaluateNoticeCompliance("2026-12-24", { submissionDate: "2026-12-01", ...win })).toBe(
      "INSUFFICIENT_NOTICE"
    );
  });

  it("handles month-end notice arithmetic (Jan 31 -> Feb 28 non-leap -> Feb 21 tolerance)", () => {
    const win = calculateNoticeDates("2026-01-31", 1, 7);
    expect(win.fullyCompliantDate).toBe("2026-02-28");
    expect(win.earliestToleratedDate).toBe("2026-02-21");
  });

  it("treats missing or withdrawn notice as NO_NOTICE", () => {
    expect(evaluateNoticeCompliance("2026-12-31", null)).toBe("NO_NOTICE");
    expect(
      evaluateNoticeCompliance("2027-01-15", {
        submissionDate: "2026-12-01",
        fullyCompliantDate: "2027-01-01",
        earliestToleratedDate: "2026-12-25",
        status: "WITHDRAWN",
      })
    ).toBe("NO_NOTICE");
  });

  it("uses actual vacating date rather than expected date for compliance", () => {
    const win = calculateNoticeDates("2026-12-01", 1, 7);
    // Even if expected date was 2027-01-05, actual vacating on 2026-12-20 is INSUFFICIENT_NOTICE
    expect(evaluateNoticeCompliance("2026-12-20", { submissionDate: "2026-12-01", ...win })).toBe(
      "INSUFFICIENT_NOTICE"
    );
  });

  it("computes 6 calendar month minimum stay lock-in completion date", () => {
    expect(getMinimumStayCompletionDate("2026-12-16", 6)).toBe("2027-06-16");
    expect(getMinimumStayCompletionDate("2026-08-31", 6)).toBe("2027-02-28");
  });
});
