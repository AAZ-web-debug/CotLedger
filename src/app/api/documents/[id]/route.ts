import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import {
  deleteTenantDocument,
  verifyTenantDocument,
} from "@/server/services/documents/storage-service";

const patchSchema = z.object({
  status: z.enum(["VERIFIED", "REJECTED"]),
  rejectionReason: z.string().trim().max(300).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = patchSchema.parse(await req.json());
    const updated = await verifyTenantDocument(prisma, user, {
      documentId: id,
      status: body.status,
      rejectionReason: body.rejectionReason,
    });
    return NextResponse.json({ document: updated });
  } catch (error) {
    return handleRouteError(error, "documents/patch");
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const reason = String(body?.reason || "Retention / owner deletion");
    const updated = await deleteTenantDocument(prisma, user, id, reason);
    return NextResponse.json({ document: updated });
  } catch (error) {
    return handleRouteError(error, "documents/delete");
  }
}
