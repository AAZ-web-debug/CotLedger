import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { runRentGenerationJob } from "@/server/services/billing/billing-service";
import { localDateSchema } from "@/lib/validation/schemas";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = await req.json().catch(() => ({}));
    const asOfDate = body?.asOfDate ? localDateSchema.parse(body.asOfDate) : undefined;

    const summary = await runRentGenerationJob(prisma, {
      propertyId: user.propertyId,
      asOfDate,
      triggeredBy: "MANUAL",
      actor: user,
    });

    return NextResponse.json(summary);
  } catch (error) {
    return handleRouteError(error, "billing/reconcile");
  }
}
