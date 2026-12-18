import React from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { getDashboardSnapshot } from "@/server/services/reports/ledger-queries";
import { syncSystemNotifications } from "@/server/services/notifications/notification-service";
import { DashboardClient } from "@/components/dashboard/dashboard-client";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  await syncSystemNotifications(prisma, user.propertyId);
  const [snapshot, recentLogs] = await Promise.all([
    getDashboardSnapshot(prisma, user.propertyId),
    prisma.auditLog.findMany({
      where: { propertyId: user.propertyId },
      orderBy: { createdAt: "desc" },
      take: 6,
      include: {
        actor: { select: { fullName: true } },
      },
    }),
  ]);

  const recentActivity = recentLogs.map((l) => ({
    id: l.id,
    action: l.action,
    entityType: l.entityType,
    summary: l.reason
      ? `${l.action.replace(/_/g, " ")} — ${l.reason}`
      : `${l.action.replace(/_/g, " ")} (${l.entityType})`,
    actorName: l.actor?.fullName || l.actorRole,
    createdAt: l.createdAt.toISOString(),
  }));

  return (
    <DashboardClient
      initialData={JSON.parse(JSON.stringify(snapshot))}
      recentActivity={recentActivity}
      userName={user.fullName}
    />
  );
}
