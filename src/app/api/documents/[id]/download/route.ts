import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import {
  assertPermission,
  hasPermission,
  PERMISSIONS,
} from "@/server/authorization/permissions";
import {
  isSensitiveDocumentCategory,
  readLocalDocumentBytes,
  verifyLocalDownloadToken,
} from "@/server/services/documents/storage-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_TENANTS);

    const { id } = await context.params;
    const expiresRaw = req.nextUrl.searchParams.get("expires");
    const sig = req.nextUrl.searchParams.get("sig");

    if (!expiresRaw || !sig) {
      return NextResponse.json({ error: "Missing signed token parameters" }, { status: 403 });
    }

    const expiresUnixSec = Number(expiresRaw);
    if (!verifyLocalDownloadToken(id, expiresUnixSec, sig)) {
      return NextResponse.json({ error: "Signed URL is invalid or expired" }, { status: 403 });
    }

    const doc = await prisma.tenantDocument.findUniqueOrThrow({ where: { id } });
    if (doc.propertyId !== user.propertyId || doc.deletedAt) {
      return NextResponse.json({ error: "Document unavailable" }, { status: 404 });
    }

    if (
      isSensitiveDocumentCategory(doc.category) &&
      !hasPermission(user, PERMISSIONS.VIEW_SENSITIVE_DOCUMENTS)
    ) {
      return NextResponse.json(
        { error: "Forbidden: missing sensitive document access permission" },
        { status: 403 }
      );
    }

    const bytes = await readLocalDocumentBytes(doc.storagePath);
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Disposition": `inline; filename="${doc.originalFileName.replace(/"/g, "")}"`,
        "Cache-Control": "no-store, private",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleRouteError(error, "documents/download");
  }
}
