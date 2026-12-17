const INR_FORMATTER_WHOLE = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const INR_FORMATTER_PAISE = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const MAX_SAFE_PAISE = 2_000_000_000; // ₹2,00,00,000 (safe within 32-bit signed Postgres INT)

/**
 * Parses a rupee input (number or string like "2000", "645.16") into exact integer paise
 * without floating-point precision loss.
 */
export function rupeesToPaise(input: number | string): number {
  const raw = typeof input === "number" ? input.toString() : input.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error(`Invalid currency amount: "${raw}"`);
  }
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [wholePart = "0", fracPart = ""] = unsigned.split(".");
  const paddedFrac = fracPart.padEnd(2, "0");
  const paise = Number(wholePart) * 100 + Number(paddedFrac);
  const signed = negative ? -paise : paise;

  if (!Number.isSafeInteger(signed) || Math.abs(signed) > MAX_SAFE_PAISE) {
    throw new Error(`Currency amount out of allowed bounds: "${raw}"`);
  }
  return signed === 0 ? 0 : signed;
}

export function paiseToRupees(paise: number): number {
  assertIntegerPaise(paise, "paiseToRupees");
  return Number((paise / 100).toFixed(2));
}

export function assertIntegerPaise(value: number, context = "amount"): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Expected integer paise for ${context}, received ${value}`);
  }
}

export function formatINR(
  paise: number,
  options?: { showPaise?: boolean; showPlus?: boolean }
): string {
  assertIntegerPaise(paise, "formatINR");
  const abs = Math.abs(paise);
  const useDecimals = options?.showPaise || abs % 100 !== 0;
  const formatter = useDecimals ? INR_FORMATTER_PAISE : INR_FORMATTER_WHOLE;
  const formattedAbs = formatter.format(abs / 100);
  if (paise < 0) return `-${formattedAbs}`;
  if (paise > 0 && options?.showPlus) return `+${formattedAbs}`;
  return formattedAbs;
}

/**
 * Deterministically splits totalPaise among `count` recipients so that
 * the sum of returned integer paise equals `totalPaise` with zero rounding loss.
 * Example: 100000 (₹1,000) / 3 => [33334, 33333, 33333]
 */
export function splitEquallyDeterministic(totalPaise: number, count: number): number[] {
  assertIntegerPaise(totalPaise, "splitEquallyDeterministic.totalPaise");
  if (!Number.isInteger(count) || count <= 0) {
    throw new Error(`Allocation count must be a positive integer, received ${count}`);
  }
  if (totalPaise < 0) {
    throw new Error("Total amount to split cannot be negative");
  }
  const base = Math.floor(totalPaise / count);
  const remainder = totalPaise % count;
  const shares: number[] = [];
  for (let i = 0; i < count; i++) {
    shares.push(i < remainder ? base + 1 : base);
  }
  return shares;
}

/**
 * Prorates a monthly cycle rent amount by occupied days / total cycle days,
 * rounded half-up to the nearest paisa.
 */
export function proratePaise(
  monthlyPaise: number,
  occupiedDays: number,
  totalCycleDays: number
): number {
  assertIntegerPaise(monthlyPaise, "proratePaise.monthlyPaise");
  if (totalCycleDays <= 0) {
    throw new Error(`totalCycleDays must be positive, received ${totalCycleDays}`);
  }
  if (occupiedDays <= 0) return 0;
  if (occupiedDays >= totalCycleDays) return monthlyPaise;
  return Math.round((monthlyPaise * occupiedDays) / totalCycleDays);
}

/**
 * Neutralizes spreadsheet formula injection for CSV/XLSX text exports.
 */
export function sanitizeSpreadsheetCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}
