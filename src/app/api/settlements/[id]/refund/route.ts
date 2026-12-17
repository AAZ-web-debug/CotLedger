import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { recordSettlementRefundSchema } from "@/lib/validation/schemas";
import { recordSettlementRefundPayment } from "@/server/services/settlements/settlement-service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = recordSettlementRefundSchema.parse({
      ...(await req.json()),
      settlementId: id,
    });
    const settlement = await recordSettlementRefundPayment(prisma, user, body);
    return NextResponse.json({ settlement });
  } catch (error) {
    return handleRouteError(error, "settlements/refund");
  }
}
