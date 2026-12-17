import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { reverseElectricityBill } from "@/server/services/electricity/electricity-service";

const schema = z.object({
  reason: z.string().trim().min(5).max(300),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const result = await reverseElectricityBill(prisma, user, id, body.reason);
    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError(error, "electricity/reverse");
  }
}
