import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { createNoticeSchema } from "@/lib/validation/schemas";
import { submitTenantNotice } from "@/server/services/settlements/settlement-service";
import { utcDateToLocalDate } from "@/lib/dates/calendar";

export async function GET() {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_TENANTS);

    const notices = await prisma.notice.findMany({
      where: { tenancy: { propertyId: user.propertyId } },
      include: {
        tenancy: {
          include: {
            tenant: { select: { fullLegalName: true, mobileNumber: true } },
            currentBed: { select: { code: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      notices: notices.map((n) => ({
        id: n.id,
        tenancyId: n.tenancyId,
        tenantName: n.tenancy.tenant.fullLegalName,
        bedCode: n.tenancy.currentBed?.code ?? "VACATED",
        submissionDate: utcDateToLocalDate(n.submissionDate),
        expectedVacatingDate: utcDateToLocalDate(n.expectedVacatingDate),
        fullyCompliantDate: utcDateToLocalDate(n.fullyCompliantDate),
        earliestToleratedDate: utcDateToLocalDate(n.earliestToleratedDate),
        actualVacatingDate: n.actualVacatingDate
          ? utcDateToLocalDate(n.actualVacatingDate)
          : null,
        status: n.status,
        notes: n.notes,
        withdrawnReason: n.withdrawnReason,
      })),
    });
  } catch (error) {
    return handleRouteError(error, "notices/get");
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = createNoticeSchema.parse(await req.json());
    const notice = await submitTenantNotice(prisma, user, body);
    return NextResponse.json({ notice }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "notices/post");
  }
}
