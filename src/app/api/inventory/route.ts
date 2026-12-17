import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { localDateSchema } from "@/lib/validation/schemas";
import { localDateToUtcDate, utcDateToLocalDate } from "@/lib/dates/calendar";

export async function GET() {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_DASHBOARD);

    const items = await prisma.inventoryItem.findMany({
      where: { propertyId: user.propertyId },
      include: {
        room: { select: { name: true } },
        bed: { select: { code: true } },
      },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    });

    return NextResponse.json({
      items: items.map((i) => ({
        ...i,
        purchaseDate: i.purchaseDate ? utcDateToLocalDate(i.purchaseDate) : null,
        roomName: i.room?.name ?? null,
        bedCode: i.bed?.code ?? null,
      })),
    });
  } catch (error) {
    return handleRouteError(error, "inventory/get");
  }
}

const createSchema = z.object({
  roomId: z.string().uuid().optional().nullable(),
  bedId: z.string().uuid().optional().nullable(),
  category: z.enum(["BED", "MATTRESS", "FAN", "CUPBOARD", "APPLIANCE", "OTHER"]),
  name: z.string().trim().min(2).max(120),
  assetTag: z.string().trim().max(60).optional().nullable(),
  condition: z.enum(["GOOD", "FAIR", "NEEDS_REPAIR", "REPLACED"]).default("GOOD"),
  purchaseDate: localDateSchema.optional().nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.MANAGE_MAINTENANCE);
    const body = createSchema.parse(await req.json());

    const item = await prisma.inventoryItem.create({
      data: {
        propertyId: user.propertyId,
        roomId: body.roomId ?? null,
        bedId: body.bedId ?? null,
        category: body.category,
        name: body.name,
        assetTag: body.assetTag ?? null,
        condition: body.condition,
        purchaseDate: body.purchaseDate ? localDateToUtcDate(body.purchaseDate) : null,
        notes: body.notes ?? null,
      },
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "inventory/post");
  }
}

const patchSchema = z.object({
  id: z.string().uuid(),
  condition: z.enum(["GOOD", "FAIR", "NEEDS_REPAIR", "REPLACED"]),
  notes: z.string().trim().max(300).optional().nullable(),
});

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.MANAGE_MAINTENANCE);
    const body = patchSchema.parse(await req.json());

    const updated = await prisma.inventoryItem.updateMany({
      where: { id: body.id, propertyId: user.propertyId },
      data: {
        condition: body.condition,
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
    });

    return NextResponse.json({ updatedCount: updated.count });
  } catch (error) {
    return handleRouteError(error, "inventory/patch");
  }
}
