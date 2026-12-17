import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_TENANTS);

    const q = (req.nextUrl.searchParams.get("q") || "").trim();
    if (q.length < 2) {
      return NextResponse.json({ results: [] });
    }

    const [tenants, beds, receipts] = await Promise.all([
      prisma.tenancy.findMany({
        where: {
          propertyId: user.propertyId,
          OR: [
            { tenant: { fullLegalName: { contains: q, mode: "insensitive" } } },
            { tenant: { mobileNumber: { contains: q } } },
            { tenant: { tenantCode: { contains: q, mode: "insensitive" } } },
            { tenant: { employment: { companyName: { contains: q, mode: "insensitive" } } } },
            { currentBed: { code: { contains: q, mode: "insensitive" } } },
          ],
        },
        include: {
          tenant: true,
          currentBed: true,
        },
        take: 8,
      }),
      prisma.bed.findMany({
        where: {
          propertyId: user.propertyId,
          code: { contains: q, mode: "insensitive" },
        },
        take: 4,
      }),
      prisma.receipt.findMany({
        where: {
          propertyId: user.propertyId,
          receiptNumber: { contains: q, mode: "insensitive" },
        },
        take: 4,
      }),
    ]);

    const results = [
      ...tenants.map((t) => ({
        type: "TENANT" as const,
        id: t.id,
        title: t.tenant.fullLegalName,
        subtitle: `${t.currentBed?.code ?? t.status} • ${t.tenant.tenantCode} • ${t.tenant.mobileNumber}`,
        href: `/tenants/${t.id}`,
      })),
      ...beds.map((b) => ({
        type: "BED" as const,
        id: b.id,
        title: `Cot ${b.code}`,
        subtitle: `Status: ${b.status}`,
        href: `/rooms`,
      })),
      ...receipts.map((r) => ({
        type: "RECEIPT" as const,
        id: r.id,
        title: r.receiptNumber,
        subtitle: `Receipt (${r.receiptType})`,
        href: `/api/receipts/${r.id}/pdf`,
      })),
    ];

    return NextResponse.json({ results });
  } catch (error) {
    return handleRouteError(error, "search/get");
  }
}
