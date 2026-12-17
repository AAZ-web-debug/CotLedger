import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { recordAuditLog } from "@/server/services/audit/logger";

const schema = z.object({
  underMaintenance: z.boolean(),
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
    const body = schema.parse(await req.json());

    const updated = await prisma.$transaction(async (tx) => {
      const bed = await tx.bed.findUniqueOrThrow({ where: { id } });
      if (bed.propertyId !== user.propertyId) {
        throw new Error("Cross-property access forbidden");
      }
      if (bed.status === "OCCUPIED" && body.underMaintenance) {
        throw new Error("Cannot place an occupied bed under maintenance. Transfer or checkout the tenant first.");
      }

      const nextStatus = body.underMaintenance ? "UNDER_MAINTENANCE" : "VACANT";
      const res = await tx.bed.update({
        where: { id: bed.id },
        data: {
          status: nextStatus,
          maintenanceNotes: body.underMaintenance ? body.notes ?? "Marked under maintenance" : null,
        },
      });

      await recordAuditLog(tx, {
        propertyId: user.propertyId,
        actorId: user.id,
        actorRole: user.role,
        action: "BED_MAINTENANCE_TOGGLED",
        entityType: "Bed",
        entityId: bed.id,
        previousValues: { status: bed.status },
        newValues: { status: nextStatus, notes: body.notes },
      });

      return res;
    });

    return NextResponse.json({ bed: updated });
  } catch (error) {
    return handleRouteError(error, "beds/maintenance");
  }
}
