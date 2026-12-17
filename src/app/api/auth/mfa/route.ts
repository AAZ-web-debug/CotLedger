import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import {
  generateTotpSetup,
  handleRouteError,
  requireAuth,
  verifyTotpCode,
} from "@/lib/auth/session";
import { recordAuditLog } from "@/server/services/audit/logger";

export async function GET() {
  try {
    const user = await requireAuth();
    const setup = generateTotpSetup(user.email);
    await prisma.localCredential.updateMany({
      where: { userId: user.id },
      data: { mfaSecret: setup.secretBase32 },
    });
    return NextResponse.json({
      mfaEnabled: user.mfaEnabled,
      secretBase32: setup.secretBase32,
      otpauthUri: setup.otpauthUri,
    });
  } catch (error) {
    return handleRouteError(error, "auth/mfa/get");
  }
}

const mfaActionSchema = z.object({
  action: z.enum(["enable", "disable"]),
  code: z.string().trim().min(6).max(6).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = mfaActionSchema.parse(await req.json());

    const cred = await prisma.localCredential.findUnique({
      where: { userId: user.id },
    });

    if (body.action === "enable") {
      if (!cred?.mfaSecret || !body.code || !verifyTotpCode(cred.mfaSecret, body.code)) {
        return NextResponse.json(
          { error: "Invalid 6-digit authenticator code" },
          { status: 400 }
        );
      }

      await prisma.$transaction(async (tx) => {
        await tx.userProfile.update({
          where: { id: user.id },
          data: { mfaEnabled: true },
        });
        await recordAuditLog(tx, {
          propertyId: user.propertyId,
          actorId: user.id,
          actorRole: user.role,
          action: "MFA_ENABLED",
          entityType: "UserProfile",
          entityId: user.id,
        });
      });

      return NextResponse.json({ mfaEnabled: true });
    }

    await prisma.$transaction(async (tx) => {
      await tx.userProfile.update({
        where: { id: user.id },
        data: { mfaEnabled: false },
      });
      await tx.localCredential.updateMany({
        where: { userId: user.id },
        data: { mfaSecret: null },
      });
      await recordAuditLog(tx, {
        propertyId: user.propertyId,
        actorId: user.id,
        actorRole: user.role,
        action: "MFA_DISABLED",
        entityType: "UserProfile",
        entityId: user.id,
      });
    });

    return NextResponse.json({ mfaEnabled: false });
  } catch (error) {
    return handleRouteError(error, "auth/mfa/post");
  }
}
