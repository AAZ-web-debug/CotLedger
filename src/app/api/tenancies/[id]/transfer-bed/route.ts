import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { localDateSchema } from "@/lib/validation/schemas";
import { transferTenantBed } from "@/server/services/tenancy/tenancy-service";

const transferSchema = z.object({
  targetBedId: z.string().uuid(),
  transferDate: localDateSchema,
  reason: z.string().trim().min(3).max(300),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = transferSchema.parse(await req.json());

    const updated = await transferTenantBed(prisma, user, {
      tenancyId: id,
      targetBedId: body.targetBedId,
      transferDate: body.transferDate,
      reason: body.reason,
    });

    return NextResponse.json({ tenancy: updated });
  } catch (error) {
    return handleRouteError(error, "tenancies/transfer-bed");
  }
}
