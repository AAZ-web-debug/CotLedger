import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import {
  composeReminderMessage,
  createReminderRecord,
} from "@/server/services/notifications/notification-service";
import { getPropertyOutstandingLedger } from "@/server/services/reports/ledger-queries";

export async function GET() {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_DASHBOARD);

    const [reminders, ledger, property] = await Promise.all([
      prisma.reminder.findMany({
        where: { propertyId: user.propertyId },
        include: {
          tenancy: {
            include: {
              tenant: { select: { fullLegalName: true, mobileNumber: true } },
              currentBed: { select: { code: true } },
            },
          },
        },
        orderBy: { generatedAt: "desc" },
        take: 100,
      }),
      getPropertyOutstandingLedger(prisma, user.propertyId, { statusFilter: "ALL" }),
      prisma.property.findUniqueOrThrow({ where: { id: user.propertyId } }),
    ]);

    const suggestions = ledger.map((r) => {
      const reminderType =
        r.status === "VACATED" && r.summary.grossOutstandingPaise > 0
          ? ("POST_CHECKOUT_BALANCE" as const)
          : r.overdueDays > 0
            ? ("OVERDUE_RENT" as const)
            : r.summary.electricityOutstandingPaise > 0 && r.summary.totalRentOutstandingPaise === 0
              ? ("PENDING_ELECTRICITY" as const)
              : r.summary.pendingDepositPaise > 0 && r.summary.grossOutstandingPaise === 0
                ? ("PENDING_DEPOSIT" as const)
                : ("UPCOMING_RENT" as const);

      return {
        tenancyId: r.tenancyId,
        tenantName: r.tenantName,
        bedCode: r.bedCode,
        mobileNumber: r.mobileNumber,
        reminderType,
        grossOutstandingPaise: r.summary.grossOutstandingPaise,
        pendingDepositPaise: r.summary.pendingDepositPaise,
        defaultMessage: composeReminderMessage({
          tenantName: r.tenantName,
          reminderType,
          pendingRentPaise: r.summary.totalRentOutstandingPaise,
          pendingElectricityPaise: r.summary.electricityOutstandingPaise,
          pendingOtherPaise: r.summary.otherChargesOutstandingPaise,
          pendingDepositPaise: r.summary.pendingDepositPaise,
          propertyName: property.name,
        }),
      };
    });

    return NextResponse.json({
      reminders: reminders.map((r) => ({
        id: r.id,
        tenancyId: r.tenancyId,
        tenantName: r.tenancy.tenant.fullLegalName,
        bedCode: r.tenancy.currentBed?.code ?? "VACATED",
        reminderType: r.reminderType,
        recipientPhone: r.recipientPhone,
        messageText: r.messageText,
        whatsappUrl: r.whatsappUrl,
        status: r.status,
        generatedAt: r.generatedAt,
        openedAt: r.openedAt,
        confirmedAt: r.confirmedAt,
      })),
      suggestions,
    });
  } catch (error) {
    return handleRouteError(error, "reminders/get");
  }
}

const createSchema = z.object({
  tenancyId: z.string().uuid(),
  reminderType: z.enum([
    "UPCOMING_RENT",
    "RENT_DUE_TODAY",
    "OVERDUE_RENT",
    "PENDING_ELECTRICITY",
    "PENDING_DEPOSIT",
    "MISSING_DOCUMENTS",
    "NOTICE_PERIOD",
    "UPCOMING_CHECKOUT",
    "POST_CHECKOUT_BALANCE",
  ]),
  messageText: z.string().trim().min(5).max(2000),
  markOpened: z.boolean().default(true),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = createSchema.parse(await req.json());
    const reminder = await createReminderRecord(prisma, user, body);
    return NextResponse.json({ reminder }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "reminders/post");
  }
}

const patchSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["WHATSAPP_OPENED", "MANUALLY_CONFIRMED_SENT"]),
});

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.SEND_REMINDERS);
    const body = patchSchema.parse(await req.json());

    const updated = await prisma.reminder.updateMany({
      where: { id: body.id, propertyId: user.propertyId },
      data: {
        status: body.status,
        ...(body.status === "WHATSAPP_OPENED" ? { openedAt: new Date() } : {}),
        ...(body.status === "MANUALLY_CONFIRMED_SENT" ? { confirmedAt: new Date() } : {}),
      },
    });

    return NextResponse.json({ updatedCount: updated.count });
  } catch (error) {
    return handleRouteError(error, "reminders/patch");
  }
}
