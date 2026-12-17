import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_AUDIT_LOGS);

    const action = req.nextUrl.searchParams.get("action") || undefined;
    const entityType = req.nextUrl.searchParams.get("entityType") || undefined;

    const logs = await prisma.auditLog.findMany({
      where: {
        propertyId: user.propertyId,
        ...(action ? { action } : {}),
        ...(entityType ? { entityType } : {}),
      },
      include: {
        actor: { select: { fullName: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    return NextResponse.json({ logs });
  } catch (error) {
    return handleRouteError(error, "admin/audit-logs/get");
  }
}
