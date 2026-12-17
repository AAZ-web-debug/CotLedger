import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ExpenseCategory } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import {
  localDateSchema,
  paisePositiveSchema,
  paymentMethodSchema,
} from "@/lib/validation/schemas";
import { localDateToUtcDate, utcDateToLocalDate } from "@/lib/dates/calendar";
import { recordAuditLog } from "@/server/services/audit/logger";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_DASHBOARD);

    const category = req.nextUrl.searchParams.get("category") as ExpenseCategory | null;
    const from = req.nextUrl.searchParams.get("from");
    const to = req.nextUrl.searchParams.get("to");

    const expenses = await prisma.expense.findMany({
      where: {
        propertyId: user.propertyId,
        isReversed: false,
        ...(category ? { category } : {}),
        ...(from || to
          ? {
              expenseDate: {
                ...(from ? { gte: localDateToUtcDate(from) } : {}),
                ...(to ? { lte: localDateToUtcDate(to) } : {}),
              },
            }
          : {}),
      },
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({
      expenses: expenses.map((e) => ({
        ...e,
        expenseDate: utcDateToLocalDate(e.expenseDate),
      })),
    });
  } catch (error) {
    return handleRouteError(error, "expenses/get");
  }
}

const createExpenseSchema = z.object({
  category: z.enum([
    "ELECTRICITY_PROVIDER",
    "CLEANING",
    "PLUMBING",
    "ELECTRICAL_REPAIR",
    "FURNITURE",
    "MATTRESS_REPLACEMENT",
    "SOCIETY_MAINTENANCE",
    "PROPERTY_REPAIRS",
    "INTERNET",
    "WATER",
    "OTHER",
  ]),
  amountPaise: paisePositiveSchema,
  expenseDate: localDateSchema,
  vendor: z.string().trim().max(120).optional().nullable(),
  paymentMethod: paymentMethodSchema,
  notes: z.string().trim().max(500).optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.RECORD_EXPENSE);
    const body = createExpenseSchema.parse(await req.json());

    const expense = await prisma.$transaction(async (tx) => {
      const created = await tx.expense.create({
        data: {
          propertyId: user.propertyId,
          category: body.category,
          amountPaise: body.amountPaise,
          expenseDate: localDateToUtcDate(body.expenseDate),
          vendor: body.vendor ?? null,
          paymentMethod: body.paymentMethod,
          notes: body.notes ?? null,
          recordedById: user.id,
        },
      });

      await recordAuditLog(tx, {
        propertyId: user.propertyId,
        actorId: user.id,
        actorRole: user.role,
        action: "EXPENSE_RECORDED",
        entityType: "Expense",
        entityId: created.id,
        newValues: {
          category: body.category,
          amountPaise: body.amountPaise,
          expenseDate: body.expenseDate,
        },
      });

      return created;
    });

    return NextResponse.json({ expense }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "expenses/post");
  }
}
