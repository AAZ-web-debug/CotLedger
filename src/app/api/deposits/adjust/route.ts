import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { localDateSchema } from "@/lib/validation/schemas";
import { recordOwnerDepositAdjustment } from "@/server/services/deposits/deposit-service";

const schema = z.object({
  tenancyId: z.string().uuid(),
  deltaPaise: z.number().int().refine((v) => v !== 0, "Adjustment cannot be zero"),
  txnDate: localDateSchema,
  reason: z.string().trim().min(5).max(300),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = schema.parse(await req.json());
    const entry = await recordOwnerDepositAdjustment(prisma, user, body);
    return NextResponse.json({ entry }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "deposits/adjust");
  }
}
