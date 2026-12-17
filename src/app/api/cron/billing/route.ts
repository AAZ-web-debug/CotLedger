import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getEnv } from "@/lib/env";
import { handleRouteError } from "@/lib/auth/session";
import { runRentGenerationJob } from "@/server/services/billing/billing-service";

export async function POST(req: NextRequest) {
  try {
    const env = getEnv();
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

    const a = Buffer.from(token);
    const b = Buffer.from(env.CRON_SECRET);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return NextResponse.json({ error: "Unauthorized cron trigger" }, { status: 401 });
    }

    const summary = await runRentGenerationJob(prisma, {
      triggeredBy: "CRON",
    });
    return NextResponse.json(summary);
  } catch (error) {
    return handleRouteError(error, "cron/billing");
  }
}
