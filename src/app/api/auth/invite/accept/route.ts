import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import {
  createLocalSessionCookie,
  handleRouteError,
  hashPassword,
  hashToken,
} from "@/lib/auth/session";
import { recordAuditLog } from "@/server/services/audit/logger";

const acceptSchema = z.object({
  token: z.string().min(16),
  password: z.string().min(10, "Password must be at least 10 characters"),
});

export async function POST(req: NextRequest) {
  try {
    const body = acceptSchema.parse(await req.json());
    const tokenHash = hashToken(body.token);

    const invite = await prisma.inviteToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!invite || invite.acceptedAt || invite.expiresAt <= new Date()) {
      return NextResponse.json(
        { error: "This invitation link is invalid or has expired." },
        { status: 400 }
      );
    }

    if (invite.user.status === "REVOKED") {
      return NextResponse.json(
        { error: "This account access has been revoked by the owner." },
        { status: 403 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.localCredential.upsert({
        where: { userId: invite.userId },
        update: {
          passwordHash: hashPassword(body.password),
          failedAttempts: 0,
          lockedUntil: null,
        },
        create: {
          userId: invite.userId,
          passwordHash: hashPassword(body.password),
        },
      });

      await tx.userProfile.update({
        where: { id: invite.userId },
        data: { status: "ACTIVE" },
      });

      await tx.inviteToken.update({
        where: { id: invite.id },
        data: { acceptedAt: new Date() },
      });

      await recordAuditLog(tx, {
        propertyId: invite.user.propertyId,
        actorId: invite.userId,
        actorRole: invite.user.role,
        action: "INVITE_ACCEPTED",
        entityType: "UserProfile",
        entityId: invite.userId,
      });
    });

    await createLocalSessionCookie(invite.userId, req.headers.get("user-agent"));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError(error, "auth/invite/accept");
  }
}
