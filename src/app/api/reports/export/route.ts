import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { getPropertyOutstandingLedger } from "@/server/services/reports/ledger-queries";
import {
  buildCsvBuffer,
  buildXlsxBuffer,
  ExportColumn,
} from "@/server/services/reports/export-service";
import { paiseToRupees } from "@/lib/money/paise";
import { utcDateToLocalDate } from "@/lib/dates/calendar";
import { resolveReportRange } from "@/server/services/reports/range";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.EXPORT_REPORTS);

    const reportType = req.nextUrl.searchParams.get("report") || "outstanding";
    const format = req.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
    const range = resolveReportRange({
      preset: req.nextUrl.searchParams.get("preset"),
      from: req.nextUrl.searchParams.get("from"),
      to: req.nextUrl.searchParams.get("to"),
    });

    let buffer: Buffer;
    let fileBase = `cotledger-${reportType}-${range.from}-to-${range.to}`;

    if (reportType === "expenses") {
      const expenses = await prisma.expense.findMany({
        where: { propertyId: user.propertyId, isReversed: false },
        orderBy: { expenseDate: "desc" },
      });
      const filtered = expenses.filter((e) => {
        const s = utcDateToLocalDate(e.expenseDate);
        return s >= range.from && s <= range.to;
      });
      const cols: ExportColumn<(typeof filtered)[number]>[] = [
        { header: "Date", key: "date", width: 14, getValue: (r) => utcDateToLocalDate(r.expenseDate) },
        { header: "Category", key: "category", width: 22, getValue: (r) => r.category },
        { header: "Vendor", key: "vendor", width: 22, getValue: (r) => r.vendor || "" },
        { header: "Method", key: "method", width: 14, getValue: (r) => r.paymentMethod },
        { header: "Amount (INR)", key: "amount", width: 16, getValue: (r) => paiseToRupees(r.amountPaise) },
        { header: "Notes", key: "notes", width: 32, getValue: (r) => r.notes || "" },
      ];
      buffer =
        format === "xlsx"
          ? await buildXlsxBuffer("Expenses", filtered, cols)
          : buildCsvBuffer(filtered, cols);
    } else if (reportType === "payments") {
      const payments = await prisma.payment.findMany({
        where: { propertyId: user.propertyId, isReversed: false },
        include: { tenancy: { include: { tenant: { select: { fullLegalName: true, tenantCode: true } } } } },
        orderBy: { paymentDate: "desc" },
      });
      const filtered = payments.filter((p) => {
        const s = utcDateToLocalDate(p.paymentDate);
        return s >= range.from && s <= range.to;
      });
      const cols: ExportColumn<(typeof filtered)[number]>[] = [
        { header: "Payment Date", key: "date", width: 14, getValue: (r) => utcDateToLocalDate(r.paymentDate) },
        { header: "Tenant Code", key: "code", width: 14, getValue: (r) => r.tenancy.tenant.tenantCode },
        { header: "Tenant Name", key: "name", width: 24, getValue: (r) => r.tenancy.tenant.fullLegalName },
        { header: "Category", key: "category", width: 18, getValue: (r) => r.paymentCategory },
        { header: "Method", key: "method", width: 14, getValue: (r) => r.paymentMethod },
        { header: "Reference", key: "ref", width: 20, getValue: (r) => r.transactionRef || "" },
        { header: "Amount (INR)", key: "amount", width: 16, getValue: (r) => paiseToRupees(r.amountPaise) },
      ];
      buffer =
        format === "xlsx"
          ? await buildXlsxBuffer("Payments", filtered, cols)
          : buildCsvBuffer(filtered, cols);
    } else {
      const rows = await getPropertyOutstandingLedger(prisma, user.propertyId, {
        statusFilter: "ALL",
      });
      fileBase = `cotledger-outstanding-${range.to}`;
      const cols: ExportColumn<(typeof rows)[number]>[] = [
        { header: "Tenant Code", key: "tenantCode", width: 14, getValue: (r) => r.tenantCode },
        { header: "Tenant Name", key: "tenantName", width: 24, getValue: (r) => r.tenantName },
        { header: "Bed", key: "bedCode", width: 10, getValue: (r) => r.bedCode },
        { header: "Status", key: "status", width: 14, getValue: (r) => r.status },
        { header: "Next Rent Due", key: "nextDue", width: 14, getValue: (r) => r.nextRentDueDate || "" },
        { header: "Rent Outstanding (INR)", key: "rent", width: 18, getValue: (r) => paiseToRupees(r.summary.totalRentOutstandingPaise) },
        { header: "Electricity Outstanding (INR)", key: "elec", width: 20, getValue: (r) => paiseToRupees(r.summary.electricityOutstandingPaise) },
        { header: "Other Charges (INR)", key: "other", width: 16, getValue: (r) => paiseToRupees(r.summary.otherChargesOutstandingPaise) },
        { header: "Gross Outstanding (INR)", key: "gross", width: 18, getValue: (r) => paiseToRupees(r.summary.grossOutstandingPaise) },
        { header: "Available Deposit (INR)", key: "dep", width: 18, getValue: (r) => paiseToRupees(r.summary.availableDepositPaise) },
        { header: "Pending Deposit (INR)", key: "pendDep", width: 18, getValue: (r) => paiseToRupees(r.summary.pendingDepositPaise) },
        { header: "Net Recoverable Beyond Deposit (INR)", key: "netRec", width: 24, getValue: (r) => paiseToRupees(r.summary.netRecoverableBeyondDepositPaise) },
      ];
      buffer =
        format === "xlsx"
          ? await buildXlsxBuffer("Outstanding Dues", rows, cols)
          : buildCsvBuffer(rows, cols);
    }

    const contentType =
      format === "xlsx"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : "text/csv; charset=utf-8";

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${fileBase}.${format}"`,
        "Cache-Control": "no-store, private",
      },
    });
  } catch (error) {
    return handleRouteError(error, "reports/export");
  }
}
