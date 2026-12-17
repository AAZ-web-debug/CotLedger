import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { getEnv } from "@/lib/env";
import { handleRouteError, hashToken, requireAuth } from "@/lib/auth/session";
import {
  assertOwner,
  DEFAULT_FAMILY_PERMISSIONS,
} from "@/server/authorization/permissions";
import { recordAuditLog } from "@/server/services/audit/logger";

export async function GET() {
  try {
    const user = await requireAuth();
    assertOwner(user);

    const accounts = await prisma.userProfile.findMany({
      where: { propertyId: user.propertyId },
      include: { permissions: true },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    });

    return NextResponse.json({
      accounts: accounts.map((a) => {
        const permMap: Record<string, boolean> =
          a.role === "OWNER" ? {} : { ...DEFAULT_FAMILY_PERMISSIONS };
        for (const p of a.permissions) {
          permMap[p.permission] = p.granted;
        }
        return {
          id: a.id,
          email: a.email,
          fullName: a.fullName,
          phone: a.phone,
          role: a.role,
          status: a.status,
          mfaEnabled: a.mfaEnabled,
          createdAt: a.createdAt,
          permissions: permMap,
        };
      }),
    });
  } catch (error) {
    return handleRouteError(error, "admin/family/get");
  }
}

const inviteSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(20).optional().nullable(),
  permissions: z.record(z.string(), z.boolean()).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertOwner(user);
    const body = inviteSchema.parse(await req.json());
    const email = body.email.toLowerCase();

    const existing = await prisma.userProfile.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists" },
        { status: 409 }
      );
    }

    const env = getEnv();
    const rawInviteToken = crypto.randomBytes(24).toString("hex");
    const tokenHash = hashToken(rawInviteToken);

    let authUserId: string | null = null;
    if (env.AUTH_PROVIDER === "supabase" && env.SUPABASE_SERVICE_ROLE_KEY) {
      const { createClient } = await import("@supabase/supabase-js");
      const admin = createClient(
        env.NEXT_PUBLIC_SUPABASE_URL!,
        env.SUPABASE_SERVICE_ROLE_KEY,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name: body.fullName, role: "FAMILY" },
      });
      if (error) {
        throw new Error(`Supabase invite failed: ${error.message}`);
      }
      authUserId = data.user?.id ?? null;
    }

    const profile = await prisma.$transaction(async (tx) => {
      const created = await tx.userProfile.create({
        data: {
          email,
          fullName: body.fullName,
          phone: body.phone ?? null,
          role: "FAMILY",
          status: env.AUTH_PROVIDER === "supabase" ? "ACTIVE" : "INVITED",
          propertyId: user.propertyId,
          authUserId,
        },
      });

      const perms = body.permissions ?? {};
      for (const [permission, granted] of Object.entries(perms)) {
        await tx.userPermission.create({
          data: {
            userId: created.id,
            permission,
            granted,
            updatedById: user.id,
          },
        });
      }

      if (env.AUTH_PROVIDER === "local") {
        await tx.inviteToken.create({
          data: {
            userId: created.id,
            tokenHash,
            expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 48), // 48 hours
          },
        });
      }

      await recordAuditLog(tx, {
        propertyId: user.propertyId,
        actorId: user.id,
        actorRole: user.role,
        action: "FAMILY_MEMBER_INVITED",
        entityType: "UserProfile",
        entityId: created.id,
        newValues: { email, fullName: body.fullName, role: "FAMILY" },
      });

      return created;
    });

    const inviteUrl =
      env.AUTH_PROVIDER === "local"
        ? `${env.NEXT_PUBLIC_APP_URL}/invite/accept?token=${rawInviteToken}`
        : null;

    return NextResponse.json({ account: profile, inviteUrl }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "admin/family/post");
  }
}
