import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { localDateSchema, paymentMethodSchema } from "@/lib/validation/schemas";
import { markElectricityProviderPaid } from "@/server/services/electricity/electricity-service";

const schema = z.object({
  paidDate: localDateSchema,
  paymentMethod: paymentMethodSchema,
  transactionRef: z.string().trim().max(120).optional().nullable(),
  recordExpenseEntry: z.boolean().default(true),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = schema.parse(await req.json());
    const bill = await markElectricityProviderPaid(prisma, user, {
      billId: id,
      ...body,
    });
    return NextResponse.json({ bill });
  } catch (error) {
    return handleRouteError(error, "electricity/provider-paid");
  }
}
