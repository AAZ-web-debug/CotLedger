import {
  addCalendarMonthsWithAnchor,
  formatLocalDateISO,
  getIndianFinancialYearBounds,
  LocalDateString,
  parseLocalDate,
  todayIST,
} from "@/lib/dates/calendar";

export function resolveReportRange(params: {
  preset?: string | null;
  from?: string | null;
  to?: string | null;
}): { from: LocalDateString; to: LocalDateString; label: string } {
  const today = todayIST();
  const { year, month } = parseLocalDate(today);
  const preset = params.preset || "this_month";

  if (preset === "custom" && params.from && params.to) {
    return { from: params.from, to: params.to, label: `${params.from} to ${params.to}` };
  }
  if (preset === "prev_month") {
    const prev = addCalendarMonthsWithAnchor(formatLocalDateISO(year, month, 1), -1, 1);
    const p = parseLocalDate(prev);
    const lastDayPrev = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate();
    return {
      from: formatLocalDateISO(p.year, p.month, 1),
      to: formatLocalDateISO(p.year, p.month, lastDayPrev),
      label: "Previous Month",
    };
  }
  if (preset === "last_3_months") {
    const start = addCalendarMonthsWithAnchor(formatLocalDateISO(year, month, 1), -2, 1);
    return { from: start, to: today, label: "Last 3 Months" };
  }
  if (preset === "last_6_months") {
    const start = addCalendarMonthsWithAnchor(formatLocalDateISO(year, month, 1), -5, 1);
    return { from: start, to: today, label: "Last 6 Months" };
  }
  if (preset === "this_fy") {
    const fy = getIndianFinancialYearBounds(today);
    return { from: fy.start, to: fy.end, label: `${fy.label} (Apr–Mar)` };
  }

  return {
    from: formatLocalDateISO(year, month, 1),
    to: today,
    label: "This Month",
  };
}
