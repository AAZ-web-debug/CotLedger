import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { getDashboardSnapshot } from "@/server/services/reports/ledger-queries";
import { utcDateToLocalDate } from "@/lib/dates/calendar";

export async function GET() {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_DASHBOARD);

    const [snapshot, rooms, occupancyHistory, reservations] = await Promise.all([
      getDashboardSnapshot(prisma, user.propertyId),
      prisma.room.findMany({
        where: { propertyId: user.propertyId },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.bedOccupancy.findMany({
        where: { tenancy: { propertyId: user.propertyId } },
        include: {
          bed: true,
          tenancy: { include: { tenant: true } },
        },
        orderBy: { startDate: "desc" },
        take: 40,
      }),
      prisma.bedReservation.findMany({
        where: { propertyId: user.propertyId, status: "ACTIVE" },
        include: { bed: true },
        orderBy: { expectedJoiningDate: "asc" },
      }),
    ]);

    return NextResponse.json({
      rooms,
      beds: snapshot.beds,
      occupancyHistory: occupancyHistory.map((o) => ({
        id: o.id,
        bedCode: o.bed.code,
        tenantName: o.tenancy.tenant.fullLegalName,
        tenancyId: o.tenancyId,
        startDate: utcDateToLocalDate(o.startDate),
        endDate: o.endDate ? utcDateToLocalDate(o.endDate) : null,
        transferReason: o.transferReason,
      })),
      reservations: reservations.map((r) => ({
        id: r.id,
        bedId: r.bedId,
        bedCode: r.bed.code,
        applicantName: r.applicantName,
        applicantPhone: r.applicantPhone,
        expectedJoiningDate: utcDateToLocalDate(r.expectedJoiningDate),
        notes: r.notes,
      })),
    });
  } catch (error) {
    return handleRouteError(error, "rooms/get");
  }
}
