import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { prisma } from "@/lib/db/prisma";
import { getEnv } from "@/lib/env";
import {
  AuthContextUser,
  AuthenticationError,
  AuthorizationError,
  DEFAULT_FAMILY_PERMISSIONS,
} from "@/server/authorization/permissions";
import { logServerError, recordAuditLog } from "@/server/services/audit/logger";
import * as OTPAuth from "otpauth";

const LOCAL_SESSION_COOKIE = "cotledger_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function hashToken(rawToken: string): string {
  const secret = process.env.APP_SECRET || "cotledger-fallback-secret-for-dev";
  return crypto.createHmac("sha256", secret).update(rawToken).digest("hex");
}

export async function checkRateLimit(
  key: string,
  maxAttempts = 10,
  windowMs = 15 * 60 * 1000
): Promise<{ allowed: boolean; remaining: number }> {
  const now = new Date();
  const bucket = await prisma.rateLimitBucket.findUnique({ where: { key } });

  if (!bucket || bucket.windowExpiresAt <= now) {
    await prisma.rateLimitBucket.upsert({
      where: { key },
      update: {
        count: 1,
        windowExpiresAt: new Date(now.getTime() + windowMs),
      },
      create: {
        key,
        count: 1,
        windowExpiresAt: new Date(now.getTime() + windowMs),
      },
    });
    return { allowed: true, remaining: maxAttempts - 1 };
  }

  if (bucket.count >= maxAttempts) {
    return { allowed: false, remaining: 0 };
  }

  const updated = await prisma.rateLimitBucket.update({
    where: { key },
    data: { count: { increment: 1 } },
  });

  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - updated.count),
  };
}

export function buildUserContext(profile: {
  id: string;
  email: string;
  fullName: string;
  role: "OWNER" | "FAMILY";
  status: "INVITED" | "ACTIVE" | "REVOKED";
  propertyId: string | null;
  mfaEnabled: boolean;
  permissions: Array<{ permission: string; granted: boolean }>;
}): AuthContextUser {
  const permMap: Record<string, boolean> =
    profile.role === "OWNER" ? {} : { ...DEFAULT_FAMILY_PERMISSIONS };

  for (const p of profile.permissions) {
    permMap[p.permission] = p.granted;
  }

  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.fullName,
    role: profile.role,
    status: profile.status,
    propertyId: profile.propertyId ?? "",
    mfaEnabled: profile.mfaEnabled,
    permissions: permMap,
  };
}

export async function getCurrentUser(): Promise<AuthContextUser | null> {
  const env = getEnv();
  const cookieStore = await cookies();

  if (env.AUTH_PROVIDER === "supabase") {
    const supabase = createServerClient(
      env.NEXT_PUBLIC_SUPABASE_URL!,
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll() {
            // Cookie writes happen in route handlers / middleware
          },
        },
      }
    );

    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;

    const profile = await prisma.userProfile.findFirst({
      where: {
        OR: [{ authUserId: data.user.id }, { email: data.user.email ?? "" }],
      },
      include: { permissions: true },
    });

    if (!profile || profile.status !== "ACTIVE" || !profile.propertyId) {
      return null;
    }
    return buildUserContext(profile);
  }

  // Local PostgreSQL session authentication
  const rawToken = cookieStore.get(LOCAL_SESSION_COOKIE)?.value;
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const session = await prisma.userSession.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: { permissions: true },
      },
    },
  });

  if (
    !session ||
    session.revokedAt !== null ||
    session.expiresAt <= new Date() ||
    session.user.status !== "ACTIVE" ||
    !session.user.propertyId
  ) {
    return null;
  }

  return buildUserContext(session.user);
}

export async function requireAuth(): Promise<AuthContextUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthenticationError("Please sign in to continue");
  }
  return user;
}

export async function createLocalSessionCookie(
  userId: string,
  userAgent?: string | null
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.userSession.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      userAgent: userAgent ?? null,
    },
  });

  const cookieStore = await cookies();
  cookieStore.set(LOCAL_SESSION_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });

  return { rawToken, expiresAt };
}

export async function destroyLocalSession(allSessions = false): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(LOCAL_SESSION_COOKIE)?.value;

  if (rawToken) {
    const tokenHash = hashToken(rawToken);
    const session = await prisma.userSession.findUnique({ where: { tokenHash } });
    if (session) {
      if (allSessions) {
        await prisma.userSession.updateMany({
          where: { userId: session.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      } else {
        await prisma.userSession.update({
          where: { id: session.id },
          data: { revokedAt: new Date() },
        });
      }
    }
  }

  cookieStore.delete(LOCAL_SESSION_COOKIE);
}

export function verifyTotpCode(secretBase32: string, code: string): boolean {
  const totp = new OTPAuth.TOTP({
    issuer: "CotLedger",
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
  const delta = totp.validate({ token: code.trim(), window: 1 });
  return delta !== null;
}

export function generateTotpSetup(email: string): {
  secretBase32: string;
  otpauthUri: string;
} {
  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: "CotLedger",
    label: email,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret,
  });
  return {
    secretBase32: secret.base32,
    otpauthUri: totp.toString(),
  };
}

export async function revokeAllUserSessions(
  actor: AuthContextUser,
  targetUserId: string
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.userSession.updateMany({
      where: { userId: targetUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await recordAuditLog(tx, {
      propertyId: actor.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "USER_SESSIONS_REVOKED",
      entityType: "UserProfile",
      entityId: targetUserId,
    });
  });
}

export function handleRouteError(error: unknown, scope = "api"): NextResponse {
  if (error instanceof AuthenticationError) {
    return NextResponse.json(
      { error: error.message || "Your session has expired. Please sign in again.", code: "SESSION_EXPIRED" },
      { status: 401 }
    );
  }
  if (error instanceof AuthorizationError) {
    return NextResponse.json(
      { error: error.message || "You do not have permission to perform this action.", code: "FORBIDDEN" },
      { status: 403 }
    );
  }
  if (error instanceof Error) {
    if (error.name === "ZodError" && "issues" in error && Array.isArray((error as { issues: unknown[] }).issues)) {
      const issues = (error as { issues: Array<{ path?: Array<string | number>; message: string }> }).issues;
      const firstMsg = issues[0]?.message || "Please check the highlighted fields.";
      const fieldErrors: Record<string, string> = {};
      for (const issue of issues) {
        const key = issue.path?.join(".") || "_form";
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      return NextResponse.json(
        { error: firstMsg, code: "VALIDATION_ERROR", fieldErrors },
        { status: 400 }
      );
    }

    const prismaCode = (error as { code?: string }).code;
    if (prismaCode === "P2002") {
      return NextResponse.json(
        { error: "A conflicting record already exists with these details.", code: "CONFLICT" },
        { status: 409 }
      );
    }
    if (prismaCode === "P2003") {
      return NextResponse.json(
        { error: "This record is linked to active financial or occupancy history and cannot be removed.", code: "DEPENDENCY_LOCKED" },
        { status: 409 }
      );
    }
    if (prismaCode === "P2025") {
      return NextResponse.json(
        { error: "The requested record could not be found.", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    const lower = error.message.toLowerCase();
    if (
      lower.includes("not found") ||
      lower.includes("no record was found")
    ) {
      return NextResponse.json({ error: "Record not found", code: "NOT_FOUND" }, { status: 404 });
    }
    if (
      lower.includes("already") ||
      lower.includes("unique constraint") ||
      lower.includes("duplicate")
    ) {
      return NextResponse.json({ error: error.message, code: "CONFLICT" }, { status: 409 });
    }
    if (
      lower.includes("required") ||
      lower.includes("invalid") ||
      lower.includes("exceeds") ||
      lower.includes("cannot") ||
      lower.includes("not available") ||
      lower.includes("forbidden") ||
      lower.includes("blocked") ||
      lower.includes("approval") ||
      lower.includes("maintenance")
    ) {
      return NextResponse.json({ error: error.message, code: "BUSINESS_RULE" }, { status: 400 });
    }
  }

  logServerError(scope, error);
  return NextResponse.json(
    { error: "Unable to complete your request right now. Please try again shortly.", code: "SERVER_ERROR" },
    { status: 500 }
  );
}
