import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db/prisma";
import { getEnv } from "@/lib/env";
import {
  checkRateLimit,
  createLocalSessionCookie,
  handleRouteError,
  verifyPassword,
  verifyTotpCode,
} from "@/lib/auth/session";
import { recordAuditLog } from "@/server/services/audit/logger";

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  totpCode: z.string().trim().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
    const body = loginSchema.parse(await req.json());
    const email = body.email.toLowerCase();

    const rate = await checkRateLimit(`auth:login:${ip}:${email}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please wait 15 minutes and try again." },
        { status: 429 }
      );
    }

    const env = getEnv();

    if (env.AUTH_PROVIDER === "supabase") {
      const cookieStore = await cookies();
      const response = NextResponse.json({ ok: true });
      const supabase = createServerClient(
        env.NEXT_PUBLIC_SUPABASE_URL!,
        env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          cookies: {
            getAll: () => cookieStore.getAll(),
            setAll: (cookiesToSet) => {
              cookiesToSet.forEach(({ name, value, options }) =>
                response.cookies.set(name, value, options)
              );
            },
          },
        }
      );

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: body.password,
      });

      if (error || !data.user) {
        return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
      }

      const profile = await prisma.userProfile.findFirst({
        where: { OR: [{ authUserId: data.user.id }, { email }] },
      });
      if (!profile || profile.status !== "ACTIVE") {
        await supabase.auth.signOut();
        return NextResponse.json(
          { error: "Your account is not active. Contact the property owner." },
          { status: 403 }
        );
      }

      return response;
    }

    // Local PostgreSQL credential authentication
    const profile = await prisma.userProfile.findUnique({
      where: { email },
      include: { localCredential: true },
    });

    if (!profile || !profile.localCredential) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    if (profile.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "Account is inactive or revoked. Contact the property owner." },
        { status: 403 }
      );
    }

    const cred = profile.localCredential;
    if (cred.lockedUntil && cred.lockedUntil > new Date()) {
      return NextResponse.json(
        { error: "Account temporarily locked due to failed login attempts. Try again shortly." },
        { status: 423 }
      );
    }

    if (!verifyPassword(body.password, cred.passwordHash)) {
      const nextAttempts = cred.failedAttempts + 1;
      await prisma.localCredential.update({
        where: { id: cred.id },
        data: {
          failedAttempts: nextAttempts,
          lockedUntil:
            nextAttempts >= 5 ? new Date(Date.now() + 10 * 60 * 1000) : null,
        },
      });
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    if (profile.mfaEnabled && cred.mfaSecret) {
      if (!body.totpCode) {
        return NextResponse.json(
          { mfaRequired: true, error: "Enter the 6-digit code from your authenticator app" },
          { status: 202 }
        );
      }
      if (!verifyTotpCode(cred.mfaSecret, body.totpCode)) {
        return NextResponse.json({ error: "Invalid authenticator code", mfaRequired: true }, { status: 401 });
      }
    }

    await prisma.localCredential.update({
      where: { id: cred.id },
      data: { failedAttempts: 0, lockedUntil: null },
    });

    await createLocalSessionCookie(profile.id, req.headers.get("user-agent"));

    await prisma.$transaction(async (tx) => {
      await recordAuditLog(tx, {
        propertyId: profile.propertyId,
        actorId: profile.id,
        actorRole: profile.role,
        action: "USER_SIGNED_IN",
        entityType: "UserProfile",
        entityId: profile.id,
      });
    });

    return NextResponse.json({
      ok: true,
      user: {
        id: profile.id,
        email: profile.email,
        fullName: profile.fullName,
        role: profile.role,
      },
    });
  } catch (error) {
    return handleRouteError(error, "auth/login");
  }
}
