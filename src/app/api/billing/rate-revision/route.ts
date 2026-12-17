import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { localDateSchema, paisePositiveSchema } from "@/lib/validation/schemas";
import { addRentalRateRevision } from "@/server/services/billing/billing-service";

const schema = z.object({
  tenancyId: z.string().uuid(),
  newMonthlyRentPaise: paisePositiveSchema,
  effectiveFrom: localDateSchema,
  reason: z.string().trim().min(5).max(300),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = schema.parse(await req.json());
    const revision = await addRentalRateRevision(prisma, user, body);
    return NextResponse.json({ revision }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "billing/rate-revision");
  }
}
