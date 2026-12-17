import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { indianPhoneSchema, localDateSchema } from "@/lib/validation/schemas";
import { localDateToUtcDate } from "@/lib/dates/calendar";
import { recordAuditLog } from "@/server/services/audit/logger";

const reserveSchema = z.object({
  applicantName: z.string().trim().min(2).max(120),
  applicantPhone: indianPhoneSchema,
  expectedJoiningDate: localDateSchema,
  notes: z.string().trim().max(300).optional().nullable(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.ALLOCATE_BED);
    const { id } = await context.params;
    const body = reserveSchema.parse(await req.json());

    const reservation = await prisma.$transaction(async (tx) => {
      const bed = await tx.bed.findUniqueOrThrow({ where: { id } });
      if (bed.propertyId !== user.propertyId) {
        throw new Error("Cross-property access forbidden");
      }
      if (bed.status !== "VACANT") {
        throw new Error(`Bed ${bed.code} must be vacant to reserve`);
      }

      const created = await tx.bedReservation.create({
        data: {
          propertyId: user.propertyId,
          bedId: bed.id,
          applicantName: body.applicantName,
          applicantPhone: body.applicantPhone,
          expectedJoiningDate: localDateToUtcDate(body.expectedJoiningDate),
          notes: body.notes ?? null,
          createdById: user.id,
        },
      });

      await tx.bed.update({
        where: { id: bed.id },
        data: { status: "RESERVED" },
      });

      await recordAuditLog(tx, {
        propertyId: user.propertyId,
        actorId: user.id,
        actorRole: user.role,
        action: "BED_RESERVED",
        entityType: "BedReservation",
        entityId: created.id,
        newValues: { bedCode: bed.code, applicantName: body.applicantName },
      });

      return created;
    });

    return NextResponse.json({ reservation }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "beds/reserve");
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.ALLOCATE_BED);
    const { id } = await context.params;

    await prisma.$transaction(async (tx) => {
      const bed = await tx.bed.findUniqueOrThrow({ where: { id } });
      if (bed.propertyId !== user.propertyId) {
        throw new Error("Cross-property access forbidden");
      }

      await tx.bedReservation.updateMany({
        where: { bedId: bed.id, status: "ACTIVE" },
        data: { status: "CANCELLED" },
      });

      if (bed.status === "RESERVED") {
        await tx.bed.update({
          where: { id: bed.id },
          data: { status: "VACANT" },
        });
      }

      await recordAuditLog(tx, {
        propertyId: user.propertyId,
        actorId: user.id,
        actorRole: user.role,
        action: "BED_RESERVATION_CANCELLED",
        entityType: "Bed",
        entityId: bed.id,
      });
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError(error, "beds/reserve/delete");
  }
}
