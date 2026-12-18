import { NextRequest, NextResponse } from "next/server";
import { DocumentCategory } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import {
  assertPermission,
  hasPermission,
  PERMISSIONS,
} from "@/server/authorization/permissions";
import {
  isSensitiveDocumentCategory,
  uploadTenantDocument,
} from "@/server/services/documents/storage-service";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_TENANTS);

    const tenantId = req.nextUrl.searchParams.get("tenantId") || undefined;
    const category = req.nextUrl.searchParams.get("category") as DocumentCategory | null;

    const docs = await prisma.tenantDocument.findMany({
      where: {
        propertyId: user.propertyId,
        deletedAt: null,
        ...(tenantId ? { tenantId } : {}),
        ...(category ? { category } : {}),
      },
      include: {
        tenant: { select: { fullLegalName: true, tenantCode: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const canViewSensitive = hasPermission(user, PERMISSIONS.VIEW_SENSITIVE_DOCUMENTS);

    return NextResponse.json({
      documents: docs.map((d) => ({
        id: d.id,
        tenantId: d.tenantId,
        tenantName: d.tenant.fullLegalName,
        tenantCode: d.tenant.tenantCode,
        tenancyId: d.tenancyId,
        category: d.category,
        originalFileName: d.originalFileName,
        mimeType: d.mimeType,
        fileSizeBytes: d.fileSizeBytes,
        maskedReference: d.maskedReference,
        verificationStatus: d.verificationStatus,
        rejectionReason: d.rejectionReason,
        notes: d.notes,
        createdAt: d.createdAt,
        canAccess: !isSensitiveDocumentCategory(d.category) || canViewSensitive,
      })),
    });
  } catch (error) {
    return handleRouteError(error, "documents/get");
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const formData = await req.formData();

    const file = formData.get("file");
    let tenantId = String(formData.get("tenantId") || "");
    const tenancyId = formData.get("tenancyId") ? String(formData.get("tenancyId")) : null;
    const category = String(formData.get("category") || "") as DocumentCategory;
    const maskedReference = formData.get("maskedReference")
      ? String(formData.get("maskedReference"))
      : null;
    const expiryDate = formData.get("expiryDate")
      ? String(formData.get("expiryDate"))
      : null;
    const notes = formData.get("notes") ? String(formData.get("notes")) : null;

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Document file is required" }, { status: 400 });
    }
    if (!tenantId && tenancyId) {
      const t = await prisma.tenancy.findUnique({
        where: { id: tenancyId },
        select: { tenantId: true },
      });
      if (t) tenantId = t.tenantId;
    }
    if (!tenantId || !category) {
      return NextResponse.json(
        { error: "tenantId and document category are required" },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const doc = await uploadTenantDocument(prisma, user, {
      tenantId,
      tenancyId,
      category,
      originalFileName: file.name || "document",
      buffer,
      maskedReference,
      expiryDate,
      notes,
    });

    return NextResponse.json({ document: doc }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "documents/post");
  }
}
