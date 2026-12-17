import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import {
  assertOwner,
  assertPermission,
  PERMISSIONS,
} from "@/server/authorization/permissions";
import {
  localDateSchema,
  paiseNonNegativeSchema,
  paisePositiveSchema,
} from "@/lib/validation/schemas";
import { localDateToUtcDate, todayIST, utcDateToLocalDate } from "@/lib/dates/calendar";
import { recordAuditLog } from "@/server/services/audit/logger";

export async function GET() {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_DASHBOARD);

    const [property, policyVersions] = await Promise.all([
      prisma.property.findUniqueOrThrow({ where: { id: user.propertyId } }),
      prisma.rentalPolicyVersion.findMany({
        where: { propertyId: user.propertyId },
        orderBy: { versionNumber: "desc" },
      }),
    ]);

    return NextResponse.json({
      property,
      currentPolicy: policyVersions[0]
        ? {
            ...policyVersions[0],
            effectiveFrom: utcDateToLocalDate(policyVersions[0].effectiveFrom),
          }
        : null,
      policyVersions: policyVersions.map((p) => ({
        ...p,
        effectiveFrom: utcDateToLocalDate(p.effectiveFrom),
      })),
    });
  } catch (error) {
    return handleRouteError(error, "settings/get");
  }
}

const patchSettingsSchema = z.object({
  property: z
    .object({
      appName: z.string().trim().min(2).max(60).optional(),
      tagline: z.string().trim().min(2).max(140).optional(),
      name: z.string().trim().min(2).max(120).optional(),
      address: z.string().trim().min(4).max(300).optional(),
      ownerName: z.string().trim().min(2).max(120).optional(),
      ownerPhone: z.string().trim().max(20).optional(),
      ownerEmail: z.string().trim().email().optional().nullable().or(z.literal("")),
    })
    .optional(),
  financialPolicy: z
    .object({
      effectiveFrom: localDateSchema.default(todayIST()),
      monthlyRentPaise: paisePositiveSchema,
      securityDepositPaise: paiseNonNegativeSchema,
      cleaningChargePaise: paiseNonNegativeSchema,
      minimumStayMonths: z.number().int().min(1).max(24),
      noticePeriodMonths: z.number().int().min(0).max(6),
      noticeToleranceDays: z.number().int().min(0).max(30),
      rentReminderLeadDays: z.number().int().min(0).max(15),
      documentRetentionDays: z.number().int().min(30).max(3650),
      mandatoryDocuments: z.array(z.string()).min(1),
      termsText: z.string().trim().min(20).max(10000),
      notes: z.string().trim().min(3).max(300),
    })
    .optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertOwner(user);
    const body = patchSettingsSchema.parse(await req.json());

    const result = await prisma.$transaction(async (tx) => {
      let updatedProperty = null;
      if (body.property) {
        const currentProp = await tx.property.findUniqueOrThrow({
          where: { id: user.propertyId },
        });
        updatedProperty = await tx.property.update({
          where: { id: user.propertyId },
          data: {
            ...(body.property.appName ? { appName: body.property.appName } : {}),
            ...(body.property.tagline ? { tagline: body.property.tagline } : {}),
            ...(body.property.name ? { name: body.property.name } : {}),
            ...(body.property.address ? { address: body.property.address } : {}),
            ...(body.property.ownerName ? { ownerName: body.property.ownerName } : {}),
            ...(body.property.ownerPhone !== undefined
              ? { ownerPhone: body.property.ownerPhone }
              : {}),
            ...(body.property.ownerEmail !== undefined
              ? { ownerEmail: body.property.ownerEmail || null }
              : {}),
          },
        });
        await recordAuditLog(tx, {
          propertyId: user.propertyId,
          actorId: user.id,
          actorRole: user.role,
          action: "PROPERTY_SETTINGS_UPDATED",
          entityType: "Property",
          entityId: user.propertyId,
          previousValues: { name: currentProp.name, appName: currentProp.appName },
          newValues: body.property,
        });
      }

      let newPolicy = null;
      if (body.financialPolicy) {
        const latest = await tx.rentalPolicyVersion.findFirst({
          where: { propertyId: user.propertyId },
          orderBy: { versionNumber: "desc" },
        });
        const nextVersion = (latest?.versionNumber ?? 0) + 1;
        newPolicy = await tx.rentalPolicyVersion.create({
          data: {
            propertyId: user.propertyId,
            versionNumber: nextVersion,
            effectiveFrom: localDateToUtcDate(body.financialPolicy.effectiveFrom),
            monthlyRentPaise: body.financialPolicy.monthlyRentPaise,
            securityDepositPaise: body.financialPolicy.securityDepositPaise,
            cleaningChargePaise: body.financialPolicy.cleaningChargePaise,
            minimumStayMonths: body.financialPolicy.minimumStayMonths,
            noticePeriodMonths: body.financialPolicy.noticePeriodMonths,
            noticeToleranceDays: body.financialPolicy.noticeToleranceDays,
            rentReminderLeadDays: body.financialPolicy.rentReminderLeadDays,
            documentRetentionDays: body.financialPolicy.documentRetentionDays,
            mandatoryDocuments: body.financialPolicy.mandatoryDocuments,
            termsText: body.financialPolicy.termsText,
            notes: body.financialPolicy.notes,
            createdById: user.id,
          },
        });

        await recordAuditLog(tx, {
          propertyId: user.propertyId,
          actorId: user.id,
          actorRole: user.role,
          action: "FINANCIAL_POLICY_VERSION_CREATED",
          entityType: "RentalPolicyVersion",
          entityId: newPolicy.id,
          newValues: {
            versionNumber: nextVersion,
            effectiveFrom: body.financialPolicy.effectiveFrom,
            monthlyRentPaise: body.financialPolicy.monthlyRentPaise,
            securityDepositPaise: body.financialPolicy.securityDepositPaise,
            cleaningChargePaise: body.financialPolicy.cleaningChargePaise,
          },
          reason: body.financialPolicy.notes,
        });
      }

      return { updatedProperty, newPolicy };
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError(error, "settings/patch");
  }
}
