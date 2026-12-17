import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { createOnboardingSchema } from "@/lib/validation/schemas";
import { onboardTenant } from "@/server/services/tenancy/tenancy-service";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = createOnboardingSchema.parse(await req.json());
    const result = await onboardTenant(prisma, user, body);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "tenants/onboarding");
  }
}
