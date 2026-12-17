import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { getDashboardSnapshot } from "@/server/services/reports/ledger-queries";
import { syncSystemNotifications } from "@/server/services/notifications/notification-service";

export async function GET() {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_DASHBOARD);

    await syncSystemNotifications(prisma, user.propertyId);
    const snapshot = await getDashboardSnapshot(prisma, user.propertyId);

    return NextResponse.json(snapshot);
  } catch (error) {
    return handleRouteError(error, "dashboard/get");
  }
}
