import ExcelJS from "exceljs";
import { sanitizeSpreadsheetCell } from "@/lib/money/paise";

export interface ExportColumn<T> {
  header: string;
  key: string;
  width?: number;
  getValue: (row: T) => string | number | null | undefined;
}

export function buildCsvBuffer<T>(
  rows: T[],
  columns: ExportColumn<T>[]
): Buffer {
  const escapeCsv = (raw: string | number | null | undefined): string => {
    const safe = sanitizeSpreadsheetCell(raw);
    if (/[",\n\r]/.test(safe)) {
      return `"${safe.replace(/"/g, '""')}"`;
    }
    return safe;
  };

  const headerLine = columns.map((c) => escapeCsv(c.header)).join(",");
  const dataLines = rows.map((row) =>
    columns.map((c) => escapeCsv(c.getValue(row))).join(",")
  );

  // UTF-8 BOM helps Excel open INR ₹ symbol cleanly
  const csv = "\uFEFF" + [headerLine, ...dataLines].join("\r\n");
  return Buffer.from(csv, "utf8");
}

export async function buildXlsxBuffer<T>(
  sheetName: string,
  rows: T[],
  columns: ExportColumn<T>[]
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "CotLedger";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetName.slice(0, 31));
  sheet.columns = columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width ?? 20,
  }));

  sheet.getRow(1).font = { bold: true };

  for (const row of rows) {
    const record: Record<string, string | number> = {};
    for (const col of columns) {
      const val = col.getValue(row);
      if (typeof val === "number") {
        record[col.key] = val;
      } else {
        record[col.key] = sanitizeSpreadsheetCell(val);
      }
    }
    sheet.addRow(record);
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
