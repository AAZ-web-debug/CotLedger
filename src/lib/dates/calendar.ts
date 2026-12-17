export type LocalDateString = string; // YYYY-MM-DD

const IST_TIMEZONE = "Asia/Kolkata";
const MONTH_NAMES_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export interface ParsedLocalDate {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export function isValidLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return false;
  return d >= 1 && d <= daysInMonth(y, m);
}

export function parseLocalDate(value: LocalDateString): ParsedLocalDate {
  if (!isValidLocalDate(value)) {
    throw new Error(`Invalid local date string: "${value}"`);
  }
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  return { year, month, day };
}

export function formatLocalDateISO(year: number, month: number, day: number): LocalDateString {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function localDateToUtcDate(value: LocalDateString): Date {
  const { year, month, day } = parseLocalDate(value);
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
}

export function utcDateToLocalDate(date: Date): LocalDateString {
  return formatLocalDateISO(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function todayIST(now: Date = new Date()): LocalDateString {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

export function formatIndianDate(value: LocalDateString | Date): string {
  const iso = value instanceof Date ? utcDateToLocalDate(value) : value;
  const { year, month, day } = parseLocalDate(iso);
  return `${String(day).padStart(2, "0")} ${MONTH_NAMES_SHORT[month - 1]} ${year}`;
}

export function formatIndianDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

/**
 * Adds calendar months while restoring the original anchor day whenever the target month supports it.
 * Example: joining 2026-01-31 (anchor 31) + 1 month => 2026-02-28; + 2 months => 2026-03-31.
 */
export function addCalendarMonthsWithAnchor(
  baseDate: LocalDateString,
  monthsToAdd: number,
  anchorDay?: number
): LocalDateString {
  const parsed = parseLocalDate(baseDate);
  const effectiveAnchor = anchorDay ?? parsed.day;
  const zeroBasedMonth = parsed.year * 12 + (parsed.month - 1) + monthsToAdd;
  const targetYear = Math.floor(zeroBasedMonth / 12);
  const targetMonth = (zeroBasedMonth % 12) + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);
  const targetDay = Math.min(effectiveAnchor, maxDay);
  return formatLocalDateISO(targetYear, targetMonth, targetDay);
}

export function addCalendarDays(baseDate: LocalDateString, days: number): LocalDateString {
  const dt = localDateToUtcDate(baseDate);
  dt.setUTCDate(dt.getUTCDate() + days);
  return utcDateToLocalDate(dt);
}

/**
 * Returns (end - start) in exact whole calendar days.
 */
export function diffCalendarDays(start: LocalDateString, end: LocalDateString): number {
  const startMs = localDateToUtcDate(start).getTime();
  const endMs = localDateToUtcDate(end).getTime();
  return Math.round((endMs - startMs) / 86_400_000);
}

export function compareLocalDates(a: LocalDateString, b: LocalDateString): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export interface RentalCycleWindow {
  cycleIndex: number;
  startInclusive: LocalDateString;
  endExclusive: LocalDateString;
  endInclusiveDisplay: LocalDateString;
  dueDate: LocalDateString;
  totalDays: number;
}

/**
 * Computes the 0-indexed rental cycle for a tenancy based on original joiningDate & anchorDay.
 * Cycle 0 starts on joiningDate and ends (exclusive) 1 calendar month later.
 */
export function getRentalCycle(
  joiningDate: LocalDateString,
  anchorDay: number,
  cycleIndex: number
): RentalCycleWindow {
  if (!Number.isInteger(cycleIndex) || cycleIndex < 0) {
    throw new Error(`cycleIndex must be a non-negative integer, received ${cycleIndex}`);
  }
  const startInclusive =
    cycleIndex === 0
      ? joiningDate
      : addCalendarMonthsWithAnchor(joiningDate, cycleIndex, anchorDay);
  const endExclusive = addCalendarMonthsWithAnchor(joiningDate, cycleIndex + 1, anchorDay);
  const endInclusiveDisplay = addCalendarDays(endExclusive, -1);
  const totalDays = diffCalendarDays(startInclusive, endExclusive);

  return {
    cycleIndex,
    startInclusive,
    endExclusive,
    endInclusiveDisplay,
    dueDate: startInclusive,
    totalDays,
  };
}

/**
 * Finds the rental cycle containing `targetDate` (startInclusive <= targetDate < endExclusive).
 */
export function findRentalCycleForDate(
  joiningDate: LocalDateString,
  anchorDay: number,
  targetDate: LocalDateString
): RentalCycleWindow {
  if (targetDate < joiningDate) {
    return getRentalCycle(joiningDate, anchorDay, 0);
  }
  const j = parseLocalDate(joiningDate);
  const t = parseLocalDate(targetDate);
  let approxIndex = Math.max(0, (t.year - j.year) * 12 + (t.month - j.month) - 1);

  while (true) {
    const cycle = getRentalCycle(joiningDate, anchorDay, approxIndex);
    if (targetDate < cycle.startInclusive) {
      approxIndex = Math.max(0, approxIndex - 1);
      continue;
    }
    if (targetDate >= cycle.endExclusive) {
      approxIndex += 1;
      continue;
    }
    return cycle;
  }
}

export function getMinimumStayCompletionDate(
  joiningDate: LocalDateString,
  minimumStayMonths = 6
): LocalDateString {
  const { day } = parseLocalDate(joiningDate);
  return addCalendarMonthsWithAnchor(joiningDate, minimumStayMonths, day);
}

export function calculateNoticeDates(
  submissionDate: LocalDateString,
  noticePeriodMonths = 1,
  toleranceDays = 7
): {
  fullyCompliantDate: LocalDateString;
  earliestToleratedDate: LocalDateString;
} {
  const { day } = parseLocalDate(submissionDate);
  const fullyCompliantDate = addCalendarMonthsWithAnchor(
    submissionDate,
    noticePeriodMonths,
    day
  );
  const earliestToleratedDate = addCalendarDays(fullyCompliantDate, -toleranceDays);
  return { fullyCompliantDate, earliestToleratedDate };
}

export type NoticeComplianceResult =
  | "FULLY_COMPLIANT"
  | "WITHIN_TOLERANCE"
  | "INSUFFICIENT_NOTICE"
  | "NO_NOTICE";

export function evaluateNoticeCompliance(
  actualVacatingDate: LocalDateString,
  notice: {
    submissionDate: LocalDateString;
    fullyCompliantDate: LocalDateString;
    earliestToleratedDate: LocalDateString;
    status?: string;
  } | null
): NoticeComplianceResult {
  if (!notice || notice.status === "WITHDRAWN") {
    return "NO_NOTICE";
  }
  if (actualVacatingDate >= notice.fullyCompliantDate) {
    return "FULLY_COMPLIANT";
  }
  if (actualVacatingDate >= notice.earliestToleratedDate) {
    return "WITHIN_TOLERANCE";
  }
  return "INSUFFICIENT_NOTICE";
}

export function getIndianFinancialYearBounds(referenceDate: LocalDateString): {
  start: LocalDateString;
  end: LocalDateString;
  label: string;
} {
  const { year, month } = parseLocalDate(referenceDate);
  const fyStartYear = month >= 4 ? year : year - 1;
  const fyEndYear = fyStartYear + 1;
  return {
    start: formatLocalDateISO(fyStartYear, 4, 1),
    end: formatLocalDateISO(fyEndYear, 3, 31),
    label: `FY ${fyStartYear}-${String(fyEndYear).slice(2)}`,
  };
}
