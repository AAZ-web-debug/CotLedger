import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { localDateSchema, paiseNonNegativeSchema } from "@/lib/validation/schemas";
import { previewSettlement } from "@/server/services/settlements/settlement-service";

const schema = z.object({
  tenancyId: z.string().uuid(),
  actualVacatingDate: localDateSchema,
  lastChargeableDate: localDateSchema.optional(),
  provisionalElectricityPaise: paiseNonNegativeSchema.optional(),
  otherDeductionsPaise: paiseNonNegativeSchema.optional(),
  waiveNoticeFullCycleRule: z.boolean().optional(),
  overriddenFinalRentPaise: paiseNonNegativeSchema.optional().nullable(),
  overriddenCleaningChargePaise: paiseNonNegativeSchema.optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = schema.parse(await req.json());
    const preview = await previewSettlement(prisma, user, body);
    return NextResponse.json(preview);
  } catch (error) {
    return handleRouteError(error, "settlements/preview");
  }
}
