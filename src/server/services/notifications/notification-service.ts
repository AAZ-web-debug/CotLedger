import { PrismaClient, ReminderType } from "@prisma/client";
import { formatINR } from "@/lib/money/paise";
import { normalizeIndianPhone } from "@/lib/validation/schemas";
import { getDashboardSnapshot } from "../reports/ledger-queries";
import { AuthContextUser, assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { recordAuditLog } from "../audit/logger";

export function buildWhatsAppClickToChatUrl(
  rawPhone: string,
  messageText: string
): string {
  const normalized = normalizeIndianPhone(rawPhone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(messageText)}`;
}

export function composeReminderMessage(params: {
  tenantName: string;
  reminderType: ReminderType;
  pendingRentPaise: number;
  pendingElectricityPaise: number;
  pendingOtherPaise: number;
  pendingDepositPaise: number;
  propertyName: string;
}): string {
  const totalOperational =
    params.pendingRentPaise +
    params.pendingElectricityPaise +
    params.pendingOtherPaise;

  if (params.reminderType === "MISSING_DOCUMENTS") {
    return [
      `Hi ${params.tenantName},`,
      ``,
      `This is a reminder from ${params.propertyName} regarding your pending verification documents.`,
      `Kindly share your remaining verification documents (masked Aadhaar / Company ID / photo) at your earliest convenience.`,
      ``,
      `Thank you.`,
    ].join("\n");
  }

  if (params.reminderType === "PENDING_DEPOSIT") {
    return [
      `Hi ${params.tenantName},`,
      ``,
      `This is a gentle reminder from ${params.propertyName} regarding your pending security deposit balance.`,
      ``,
      `Security deposit pending: ${formatINR(params.pendingDepositPaise)}`,
      ``,
      `Kindly clear the pending deposit amount.`,
      `Thank you.`,
    ].join("\n");
  }

  return [
    `Hi ${params.tenantName},`,
    ``,
    `This is a reminder regarding your pending accommodation payments at ${params.propertyName}.`,
    ``,
    `Rent pending: ${formatINR(params.pendingRentPaise)}`,
    `Electricity pending: ${formatINR(params.pendingElectricityPaise)}`,
    `Other charges: ${formatINR(params.pendingOtherPaise)}`,
    `Total outstanding: ${formatINR(totalOperational)}`,
    ``,
    `Kindly clear the outstanding amount.`,
    ``,
    `Thank you.`,
  ].join("\n");
}

export async function createReminderRecord(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: {
    tenancyId: string;
    reminderType: ReminderType;
    messageText: string;
    markOpened?: boolean;
  }
) {
  assertPermission(actor, PERMISSIONS.SEND_REMINDERS);

  const tenancy = await prisma.tenancy.findUniqueOrThrow({
    where: { id: input.tenancyId },
    include: { tenant: true },
  });
  if (tenancy.propertyId !== actor.propertyId) {
    throw new Error("Cross-property access forbidden");
  }

  const normalizedPhone = normalizeIndianPhone(tenancy.tenant.mobileNumber);
  const whatsappUrl = buildWhatsAppClickToChatUrl(
    tenancy.tenant.mobileNumber,
    input.messageText
  );

  return prisma.$transaction(async (tx) => {
    const reminder = await tx.reminder.create({
      data: {
        propertyId: actor.propertyId,
        tenancyId: tenancy.id,
        reminderType: input.reminderType,
        recipientPhone: normalizedPhone,
        messageText: input.messageText,
        whatsappUrl,
        status: input.markOpened ? "WHATSAPP_OPENED" : "GENERATED",
        generatedById: actor.id,
        openedAt: input.markOpened ? new Date() : null,
      },
    });

    await recordAuditLog(tx, {
      propertyId: actor.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "REMINDER_GENERATED",
      entityType: "Reminder",
      entityId: reminder.id,
      newValues: {
        tenancyId: tenancy.id,
        reminderType: input.reminderType,
        status: reminder.status,
      },
    });

    return reminder;
  });
}

export async function syncSystemNotifications(
  prisma: PrismaClient,
  propertyId: string
): Promise<void> {
  const snapshot = await getDashboardSnapshot(prisma, propertyId);

  const candidates: Array<{
    eventKey: string;
    category:
      | "RENT_UPCOMING"
      | "RENT_OVERDUE"
      | "UPCOMING_VACANCY"
      | "PENDING_APPROVAL"
      | "PENDING_REFUND"
      | "MISSING_DOCUMENT"
      | "FAILED_BILLING_JOB"
      | "CRITICAL_COMPLAINT";
    title: string;
    message: string;
    actionUrl: string;
  }> = [];

  for (const item of snapshot.tracker.overdueRent) {
    candidates.push({
      eventKey: `rent-overdue-${item.chargeId}`,
      category: "RENT_OVERDUE",
      title: `Overdue rent: ${item.tenantName} (${item.bedCode})`,
      message: `${formatINR(item.outstandingPaise)} overdue by ${item.overdueDays} day(s) (due ${item.dueDate})`,
      actionUrl: `/rent-payments`,
    });
  }

  for (const item of snapshot.tracker.dueTodayRent) {
    candidates.push({
      eventKey: `rent-due-today-${item.chargeId}`,
      category: "RENT_UPCOMING",
      title: `Rent due today: ${item.tenantName} (${item.bedCode})`,
      message: `${formatINR(item.outstandingPaise)} due today (${item.dueDate})`,
      actionUrl: `/rent-payments`,
    });
  }

  for (const alert of snapshot.alerts) {
    if (alert.type === "REFUND_PENDING" || alert.type === "PENDING_OWNER_APPROVAL") {
      candidates.push({
        eventKey: `settlement-${alert.type}-${alert.title}`,
        category: alert.type === "REFUND_PENDING" ? "PENDING_REFUND" : "PENDING_APPROVAL",
        title: alert.title,
        message: alert.detail,
        actionUrl: alert.href,
      });
    } else if (alert.type === "FAILED_JOB") {
      candidates.push({
        eventKey: `failed-job-${alert.detail.slice(0, 40)}`,
        category: "FAILED_BILLING_JOB",
        title: alert.title,
        message: alert.detail,
        actionUrl: alert.href,
      });
    }
  }

  for (const c of candidates) {
    await prisma.notification.upsert({
      where: { eventKey: c.eventKey },
      update: {},
      create: {
        propertyId,
        eventKey: c.eventKey,
        category: c.category,
        title: c.title,
        message: c.message,
        actionUrl: c.actionUrl,
      },
    });
  }
}
