import React from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const property = await prisma.property.findUnique({
    where: { id: user.propertyId },
    select: { appName: true, tagline: true, name: true },
  });

  return (
    <AppShell
      user={user}
      appName={property?.appName || "CotLedger"}
      tagline={property?.tagline || "Every cot. Every tenant. Every payment."}
      propertyName={property?.name || "Talegaon 2 BHK"}
    >
      {children}
    </AppShell>
  );
}
