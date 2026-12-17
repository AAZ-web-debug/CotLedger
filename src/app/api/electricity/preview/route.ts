import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { localDateSchema, paisePositiveSchema } from "@/lib/validation/schemas";
import { previewElectricityAllocation } from "@/server/services/electricity/electricity-service";

const schema = z.object({
  periodStart: localDateSchema,
  periodEnd: localDateSchema,
  totalAmountPaise: paisePositiveSchema,
  eligibleTenancyIds: z.array(z.string().uuid()).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.CREATE_ELECTRICITY_BILL);
    const body = schema.parse(await req.json());
    const preview = await previewElectricityAllocation(prisma, user.propertyId, body);
    return NextResponse.json(preview);
  } catch (error) {
    return handleRouteError(error, "electricity/preview");
  }
}
