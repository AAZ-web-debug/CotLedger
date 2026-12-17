import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { paisePositiveSchema } from "@/lib/validation/schemas";
import { applyAdvanceCreditToCharge } from "@/server/services/payments/payment-service";

const schema = z.object({
  tenancyId: z.string().uuid(),
  chargeId: z.string().uuid(),
  amountPaise: paisePositiveSchema,
  notes: z.string().trim().max(300).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = schema.parse(await req.json());
    const result = await applyAdvanceCreditToCharge(prisma, user, body);
    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError(error, "payments/apply-credit");
  }
}
