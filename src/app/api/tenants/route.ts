import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { utcDateToLocalDate } from "@/lib/dates/calendar";
import { getPropertyOutstandingLedger } from "@/server/services/reports/ledger-queries";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_TENANTS);

    const tab = req.nextUrl.searchParams.get("tab") || "ACTIVE";
    const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();

    const [tenancies, ledgerRows] = await Promise.all([
      prisma.tenancy.findMany({
        where: { propertyId: user.propertyId },
        include: {
          tenant: {
            include: {
              employment: true,
              documents: { where: { deletedAt: null } },
            },
          },
          currentBed: { include: { room: true } },
          occupancies: {
            orderBy: { startDate: "desc" },
            take: 1,
            include: { bed: { include: { room: true } } },
          },
          checklist: true,
          openingBalance: { select: { id: true } },
          _count: {
            select: {
              charges: true,
              payments: true,
              depositTxns: true,
              creditEntries: true,
              settlements: true,
              receipts: true,
              occupancies: true,
              notices: true,
              complaints: true,
              electricityAllocations: true,
              reminders: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      getPropertyOutstandingLedger(prisma, user.propertyId, { statusFilter: "ALL" }),
    ]);

    const ledgerMap = new Map(ledgerRows.map((r) => [r.tenancyId, r]));

    const filtered = tenancies
      .filter((t) => {
        if (tab === "ALL") return !t.tenant.isArchived;
        if (tab === "ARCHIVED") return t.tenant.isArchived;
        if (t.tenant.isArchived) return false;
        if (tab === "ACTIVE") return t.status === "ACTIVE";
        if (tab === "NOTICE") return t.status === "NOTICE_SERVING";
        if (tab === "UPCOMING") return t.status === "UPCOMING" || t.status === "DRAFT";
        if (tab === "VACATED") return t.status === "VACATED";
        return true;
      })
      .filter((t) => {
        if (!q) return true;
        const bedCode = t.currentBed?.code || t.occupancies[0]?.bed.code || "";
        const roomName = t.currentBed?.room.name || t.occupancies[0]?.bed.room.name || "";
        return (
          t.tenant.fullLegalName.toLowerCase().includes(q) ||
          t.tenant.mobileNumber.includes(q) ||
          t.tenant.tenantCode.toLowerCase().includes(q) ||
          (t.tenant.employment?.companyName || "").toLowerCase().includes(q) ||
          bedCode.toLowerCase().includes(q) ||
          roomName.toLowerCase().includes(q)
        );
      })
      .map((t) => {
        const ledger = ledgerMap.get(t.id);
        const bed = t.currentBed ?? t.occupancies[0]?.bed ?? null;
        const dependencyCount =
          t._count.charges +
          t._count.payments +
          t._count.depositTxns +
          t._count.creditEntries +
          t._count.settlements +
          t._count.receipts +
          t._count.occupancies +
          t._count.notices +
          t._count.complaints +
          t._count.electricityAllocations +
          t._count.reminders +
          (t.openingBalance ? 1 : 0);

        return {
          tenancyId: t.id,
          tenantId: t.tenantId,
          tenantCode: t.tenant.tenantCode,
          fullLegalName: t.tenant.fullLegalName,
          mobileNumber: t.tenant.mobileNumber,
          companyName: t.tenant.employment?.companyName ?? null,
          status: t.status,
          isArchived: t.tenant.isArchived,
          bedCode: bed?.code ?? "UNASSIGNED",
          roomName: bed?.room.name ?? "—",
          joiningDate: utcDateToLocalDate(t.joiningDate),
          minimumStayCompletionDate: utcDateToLocalDate(t.minimumStayCompletionDate),
          nextRentDueDate: ledger?.nextRentDueDate ?? null,
          grossOutstandingPaise: ledger?.summary.grossOutstandingPaise ?? 0,
          availableDepositPaise: ledger?.summary.availableDepositPaise ?? 0,
          pendingDepositPaise: ledger?.summary.pendingDepositPaise ?? 0,
          documentCount: t.tenant.documents.length,
          canArchive:
            !t.tenant.isArchived && (t.status === "VACATED" || t.status === "DRAFT"),
          canRestore: t.tenant.isArchived,
          canDelete: user.role === "OWNER" && dependencyCount === 0,
        };
      });

    return NextResponse.json({ tenants: filtered });
  } catch (error) {
    return handleRouteError(error, "tenants/get");
  }
}
