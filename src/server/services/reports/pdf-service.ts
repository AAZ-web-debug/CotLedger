import PDFDocument from "pdfkit";
import { formatIndianDate, formatIndianDateTime } from "@/lib/dates/calendar";
import { formatINR } from "@/lib/money/paise";

function formatPdfMoney(paise: number): string {
  // Standard PDF Helvetica WinAnsi encoding does not include U+20B9 (₹), so replace with Rs.
  return formatINR(paise, { showPaise: paise % 100 !== 0 }).replace("₹", "Rs. ");
}

function renderPdfToBuffer(build: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 48,
      info: { Producer: "CotLedger", Creator: "CotLedger Property Management" },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    build(doc);
    doc.end();
  });
}

export async function generatePaymentReceiptPdf(data: {
  propertyName: string;
  propertyAddress: string;
  receiptNumber: string;
  receiptType: "PAYMENT" | "SECURITY_DEPOSIT" | "FINAL_SETTLEMENT";
  isReversed: boolean;
  reversedReason?: string | null;
  tenantName: string;
  tenantCode: string;
  roomAndBed: string;
  paymentDate: Date;
  amountPaise: number;
  paymentMethod: string;
  transactionRef?: string | null;
  recordedByName: string;
  generatedAt: Date;
  allocations: Array<{ description: string; amountPaise: number }>;
  depositSummary?: {
    requiredPaise: number;
    receivedPaise: number;
    pendingPaise: number;
  };
}): Promise<Buffer> {
  return renderPdfToBuffer((doc) => {
    // Header
    doc
      .font("Helvetica-Bold")
      .fontSize(18)
      .fillColor("#0F172A")
      .text(data.propertyName);
    doc
      .font("Helvetica")
      .fontSize(10)
      .fillColor("#64748B")
      .text(data.propertyAddress);
    doc.moveDown(0.8);

    const title =
      data.receiptType === "SECURITY_DEPOSIT"
        ? "SECURITY DEPOSIT RECEIPT"
        : "PAYMENT RECEIPT";

    doc
      .font("Helvetica-Bold")
      .fontSize(14)
      .fillColor("#2563EB")
      .text(title);

    if (data.isReversed) {
      doc
        .moveDown(0.3)
        .font("Helvetica-Bold")
        .fontSize(13)
        .fillColor("#DC2626")
        .text(`STATUS: REVERSED (${data.reversedReason || "Cancelled"})`);
    }

    doc.moveDown(0.8);
    doc.strokeColor("#E2E8F0").lineWidth(1).moveTo(48, doc.y).lineTo(547, doc.y).stroke();
    doc.moveDown(0.8);

    const rows: Array<[string, string]> = [
      ["Receipt Number", data.receiptNumber],
      ["Tenant Name", `${data.tenantName} (${data.tenantCode})`],
      ["Room & Bed", data.roomAndBed],
      ["Payment Date", formatIndianDate(data.paymentDate)],
      ["Amount Received", formatPdfMoney(data.amountPaise)],
      ["Payment Method", data.paymentMethod],
      ["Transaction Ref", data.transactionRef || "—"],
      ["Recorded By", data.recordedByName],
      ["Generated At", formatIndianDateTime(data.generatedAt)],
    ];

    for (const [label, value] of rows) {
      const y = doc.y;
      doc.font("Helvetica-Bold").fontSize(10).fillColor("#475569").text(label, 48, y, { width: 170 });
      doc.font("Helvetica").fontSize(10).fillColor("#0F172A").text(value, 225, y, { width: 320 });
      doc.moveDown(0.45);
    }

    if (data.allocations.length > 0) {
      doc.moveDown(0.6);
      doc.font("Helvetica-Bold").fontSize(11).fillColor("#0F172A").text("Allocation Breakdown");
      doc.moveDown(0.4);
      for (const alloc of data.allocations) {
        const y = doc.y;
        doc.font("Helvetica").fontSize(10).fillColor("#334155").text(alloc.description, 48, y, { width: 360 });
        doc
          .font("Helvetica-Bold")
          .fontSize(10)
          .fillColor("#0F172A")
          .text(formatPdfMoney(alloc.amountPaise), 420, y, { width: 127, align: "right" });
        doc.moveDown(0.4);
      }
    }

    if (data.depositSummary) {
      doc.moveDown(0.6);
      doc.font("Helvetica-Bold").fontSize(11).fillColor("#0F172A").text("Security Deposit Summary");
      doc.moveDown(0.4);
      const depRows: Array<[string, string]> = [
        ["Required Security Deposit", formatPdfMoney(data.depositSummary.requiredPaise)],
        ["Total Deposit Received", formatPdfMoney(data.depositSummary.receivedPaise)],
        ["Pending Deposit Balance", formatPdfMoney(data.depositSummary.pendingPaise)],
      ];
      for (const [label, val] of depRows) {
        const y = doc.y;
        doc.font("Helvetica").fontSize(10).fillColor("#334155").text(label, 48, y, { width: 320 });
        doc.font("Helvetica-Bold").fontSize(10).fillColor("#0F172A").text(val, 380, y, { width: 167, align: "right" });
        doc.moveDown(0.4);
      }
    }

    doc.moveDown(1.5);
    doc
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor("#64748B")
      .text(
        "This is a system-generated receipt issued by CotLedger for private property accounting. Keep for your records.",
        48,
        doc.y,
        { width: 499 }
      );
  });
}

export async function generateSettlementStatementPdf(data: {
  propertyName: string;
  propertyAddress: string;
  receiptNumber: string;
  isReversed: boolean;
  tenantName: string;
  tenantCode: string;
  bedCode: string;
  joiningDate: Date;
  actualVacatingDate: Date;
  noticeCompliance: string;
  lockInCompliant: boolean;
  status: string;
  availableDepositPaise: number;
  calculatedFinalRentPaise: number;
  effectiveFinalRentPaise: number;
  previousRentArrearsPaise: number;
  pendingElectricityPaise: number;
  provisionalElectricityPaise: number;
  effectiveCleaningPaise: number;
  otherDeductionsPaise: number;
  eligibleCreditsPaise: number;
  settlementBalancePaise: number;
  actualRefundPaidPaise: number;
  refundPaidDate?: Date | null;
  refundPaymentMethod?: string | null;
  refundTransactionRef?: string | null;
  overrideReason?: string | null;
  lineItems: Array<{ label: string; calculatedAmountPaise: number; finalAmountPaise: number }>;
  generatedAt: Date;
}): Promise<Buffer> {
  return renderPdfToBuffer((doc) => {
    doc.font("Helvetica-Bold").fontSize(18).fillColor("#0F172A").text(data.propertyName);
    doc.font("Helvetica").fontSize(10).fillColor("#64748B").text(data.propertyAddress);
    doc.moveDown(0.7);
    doc
      .font("Helvetica-Bold")
      .fontSize(14)
      .fillColor("#2563EB")
      .text("FINAL CHECKOUT SETTLEMENT STATEMENT");

    if (data.isReversed || data.status === "REVERSED") {
      doc.font("Helvetica-Bold").fontSize(12).fillColor("#DC2626").text("STATUS: REVERSED");
    }

    doc.moveDown(0.6);
    doc.strokeColor("#E2E8F0").lineWidth(1).moveTo(48, doc.y).lineTo(547, doc.y).stroke();
    doc.moveDown(0.6);

    const meta: Array<[string, string]> = [
      ["Statement Number", data.receiptNumber],
      ["Tenant", `${data.tenantName} (${data.tenantCode})`],
      ["Bed", data.bedCode],
      ["Joining Date", formatIndianDate(data.joiningDate)],
      ["Actual Vacating Date", formatIndianDate(data.actualVacatingDate)],
      ["Notice Compliance", data.noticeCompliance.replace(/_/g, " ")],
      ["Minimum Stay (6 Months)", data.lockInCompliant ? "Compliant" : "Early Checkout (Owner Approved)"],
      ["Settlement Status", data.status.replace(/_/g, " ")],
    ];

    for (const [k, v] of meta) {
      const y = doc.y;
      doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#475569").text(k, 48, y, { width: 170 });
      doc.font("Helvetica").fontSize(9.5).fillColor("#0F172A").text(v, 225, y, { width: 320 });
      doc.moveDown(0.4);
    }

    doc.moveDown(0.6);
    doc.font("Helvetica-Bold").fontSize(11).fillColor("#0F172A").text("Financial Breakdown");
    doc.moveDown(0.4);

    const breakdown: Array<[string, string]> = [
      ["Available Security Deposit Held", formatPdfMoney(data.availableDepositPaise)],
      ["Eligible Credits (Advance / Excess Rent)", formatPdfMoney(data.eligibleCreditsPaise)],
      ["Previous Rent Arrears", formatPdfMoney(data.previousRentArrearsPaise)],
      ["Final Cycle Rent", formatPdfMoney(data.effectiveFinalRentPaise)],
      ["Pending Electricity Charges", formatPdfMoney(data.pendingElectricityPaise + data.provisionalElectricityPaise)],
      ["One-Time Checkout Cleaning Charge", formatPdfMoney(data.effectiveCleaningPaise)],
      ["Other Approved Deductions", formatPdfMoney(data.otherDeductionsPaise)],
    ];

    for (const [label, val] of breakdown) {
      const y = doc.y;
      doc.font("Helvetica").fontSize(10).fillColor("#334155").text(label, 48, y, { width: 340 });
      doc.font("Helvetica-Bold").fontSize(10).fillColor("#0F172A").text(val, 400, y, { width: 147, align: "right" });
      doc.moveDown(0.4);
    }

    doc.moveDown(0.5);
    doc.strokeColor("#CBD5E1").lineWidth(1).moveTo(48, doc.y).lineTo(547, doc.y).stroke();
    doc.moveDown(0.5);

    const finalLabel =
      data.settlementBalancePaise > 0
        ? "Net Refund Payable to Tenant"
        : data.settlementBalancePaise < 0
          ? "Additional Balance Recoverable from Tenant"
          : "Net Settlement Balance";
    const finalY = doc.y;
    doc.font("Helvetica-Bold").fontSize(12).fillColor("#0F172A").text(finalLabel, 48, finalY, { width: 340 });
    doc
      .font("Helvetica-Bold")
      .fontSize(12)
      .fillColor(data.settlementBalancePaise >= 0 ? "#16A34A" : "#DC2626")
      .text(formatPdfMoney(Math.abs(data.settlementBalancePaise)), 400, finalY, {
        width: 147,
        align: "right",
      });

    doc.moveDown(0.8);
    doc
      .font("Helvetica")
      .fontSize(9.5)
      .fillColor("#334155")
      .text(
        `Actual Refund Paid: ${formatPdfMoney(data.actualRefundPaidPaise)}${
          data.refundPaidDate ? ` on ${formatIndianDate(data.refundPaidDate)}` : ""
        }${data.refundPaymentMethod ? ` via ${data.refundPaymentMethod}` : ""}${
          data.refundTransactionRef ? ` (Ref: ${data.refundTransactionRef})` : ""
        }`
      );

    if (data.overrideReason) {
      doc.moveDown(0.4);
      doc.font("Helvetica").fontSize(9.5).fillColor("#475569").text(`Owner Override Note: ${data.overrideReason}`);
    }

    doc.moveDown(1.2);
    doc
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor("#64748B")
      .text(`Generated by CotLedger on ${formatIndianDateTime(data.generatedAt)}.`);
  });
}
