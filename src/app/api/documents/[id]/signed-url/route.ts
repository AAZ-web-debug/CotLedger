import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { createSignedDocumentAccessUrl } from "@/server/services/documents/storage-service";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;
    const result = await createSignedDocumentAccessUrl(prisma, user, id, 60);
    return NextResponse.json(result);
  } catch (error) {
    return handleRouteError(error, "documents/signed-url");
  }
}
