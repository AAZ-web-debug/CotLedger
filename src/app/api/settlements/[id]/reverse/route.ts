import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { reverseSettlement } from "@/server/services/settlements/settlement-service";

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
    const settlement = await reverseSettlement(prisma, user, id, body.reason);
    return NextResponse.json({ settlement });
  } catch (error) {
    return handleRouteError(error, "settlements/reverse");
  }
}
