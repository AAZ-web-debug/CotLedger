import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { syncSystemNotifications } from "@/server/services/notifications/notification-service";

export async function GET() {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_DASHBOARD);

    await syncSystemNotifications(prisma, user.propertyId);
    const notifications = await prisma.notification.findMany({
      where: { propertyId: user.propertyId },
      orderBy: [{ isRead: "asc" }, { createdAt: "desc" }],
      take: 30,
    });

    return NextResponse.json({
      notifications,
      unreadCount: notifications.filter((n) => !n.isRead).length,
    });
  } catch (error) {
    return handleRouteError(error, "notifications/get");
  }
}

const patchSchema = z.object({
  id: z.string().uuid().optional(),
  markAllRead: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_DASHBOARD);
    const body = patchSchema.parse(await req.json());

    if (body.markAllRead) {
      await prisma.notification.updateMany({
        where: { propertyId: user.propertyId, isRead: false },
        data: { isRead: true, readAt: new Date() },
      });
    } else if (body.id) {
      await prisma.notification.updateMany({
        where: { id: body.id, propertyId: user.propertyId },
        data: { isRead: true, readAt: new Date() },
      });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError(error, "notifications/patch");
  }
}
