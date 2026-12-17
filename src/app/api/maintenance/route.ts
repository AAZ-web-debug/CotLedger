import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { localDateSchema, paiseNonNegativeSchema } from "@/lib/validation/schemas";
import { localDateToUtcDate, utcDateToLocalDate } from "@/lib/dates/calendar";
import { recordAuditLog } from "@/server/services/audit/logger";

export async function GET() {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_DASHBOARD);

    const requests = await prisma.maintenanceRequest.findMany({
      where: { propertyId: user.propertyId },
      include: {
        room: { select: { name: true } },
        bed: { select: { code: true } },
      },
      orderBy: [{ createdAt: "desc" }],
    });

    return NextResponse.json({
      requests: requests.map((r) => ({
        ...r,
        reportedDate: utcDateToLocalDate(r.reportedDate),
        completionDate: r.completionDate ? utcDateToLocalDate(r.completionDate) : null,
        roomName: r.room?.name ?? null,
        bedCode: r.bed?.code ?? null,
      })),
    });
  } catch (error) {
    return handleRouteError(error, "maintenance/get");
  }
}

const createSchema = z.object({
  roomId: z.string().uuid().optional().nullable(),
  bedId: z.string().uuid().optional().nullable(),
  issueDescription: z.string().trim().min(4).max(500),
  reportedDate: localDateSchema,
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  assignedTo: z.string().trim().max(120).optional().nullable(),
  estimatedCostPaise: paiseNonNegativeSchema.optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.MANAGE_MAINTENANCE);
    const body = createSchema.parse(await req.json());

    const created = await prisma.$transaction(async (tx) => {
      const item = await tx.maintenanceRequest.create({
        data: {
          propertyId: user.propertyId,
          roomId: body.roomId ?? null,
          bedId: body.bedId ?? null,
          issueDescription: body.issueDescription,
          reportedDate: localDateToUtcDate(body.reportedDate),
          priority: body.priority,
          assignedTo: body.assignedTo ?? null,
          estimatedCostPaise: body.estimatedCostPaise ?? null,
          notes: body.notes ?? null,
          recordedById: user.id,
        },
      });
      await recordAuditLog(tx, {
        propertyId: user.propertyId,
        actorId: user.id,
        actorRole: user.role,
        action: "MAINTENANCE_CREATED",
        entityType: "MaintenanceRequest",
        entityId: item.id,
      });
      return item;
    });

    return NextResponse.json({ request: created }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "maintenance/post");
  }
}

const patchSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["REPORTED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  actualCostPaise: paiseNonNegativeSchema.optional().nullable(),
  completionDate: localDateSchema.optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
});

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.MANAGE_MAINTENANCE);
    const body = patchSchema.parse(await req.json());

    const updated = await prisma.maintenanceRequest.updateMany({
      where: { id: body.id, propertyId: user.propertyId },
      data: {
        status: body.status,
        ...(body.actualCostPaise !== undefined ? { actualCostPaise: body.actualCostPaise } : {}),
        ...(body.completionDate ? { completionDate: localDateToUtcDate(body.completionDate) } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
    });

    return NextResponse.json({ updatedCount: updated.count });
  } catch (error) {
    return handleRouteError(error, "maintenance/patch");
  }
}
