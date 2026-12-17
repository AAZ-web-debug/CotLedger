import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { openingBalanceSchema } from "@/lib/validation/schemas";
import { migrateOpeningBalanceTenant } from "@/server/services/tenancy/tenancy-service";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = openingBalanceSchema.parse(await req.json());
    const result = await migrateOpeningBalanceTenant(prisma, user, body);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "tenants/migrate");
  }
}
