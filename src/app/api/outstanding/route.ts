import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { getPropertyOutstandingLedger } from "@/server/services/reports/ledger-queries";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_REPORTS);

    const statusParam = req.nextUrl.searchParams.get("status") || "ACTIVE";
    const statusFilter =
      statusParam === "VACATED" ? "VACATED" : statusParam === "ALL" ? "ALL" : "ACTIVE";

    const rows = await getPropertyOutstandingLedger(prisma, user.propertyId, {
      statusFilter,
    });

    return NextResponse.json({ rows });
  } catch (error) {
    return handleRouteError(error, "outstanding/get");
  }
}
