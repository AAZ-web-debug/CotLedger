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
  const snapshot = await getDashboardSnapshot(prisma, user.propertyId);

  return (
    <DashboardClient
      initialData={JSON.parse(JSON.stringify(snapshot))}
      userName={user.fullName}
    />
  );
}
