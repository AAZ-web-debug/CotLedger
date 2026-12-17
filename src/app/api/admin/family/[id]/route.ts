import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertOwner } from "@/server/authorization/permissions";
import { recordAuditLog } from "@/server/services/audit/logger";

const patchSchema = z.object({
  status: z.enum(["ACTIVE", "REVOKED"]).optional(),
  permissions: z.record(z.string(), z.boolean()).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    assertOwner(user);
    const { id } = await context.params;
    const body = patchSchema.parse(await req.json());

    const target = await prisma.userProfile.findUniqueOrThrow({ where: { id } });
    if (target.propertyId !== user.propertyId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (target.id === user.id && body.status === "REVOKED") {
      return NextResponse.json(
        { error: "Owner cannot revoke their own account" },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      if (body.status) {
        await tx.userProfile.update({
          where: { id: target.id },
          data: { status: body.status },
        });
        if (body.status === "REVOKED") {
          await tx.userSession.updateMany({
            where: { userId: target.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
      }

      if (body.permissions) {
        for (const [permission, granted] of Object.entries(body.permissions)) {
          await tx.userPermission.upsert({
            where: { userId_permission: { userId: target.id, permission } },
            update: { granted, updatedById: user.id },
            create: {
              userId: target.id,
              permission,
              granted,
              updatedById: user.id,
            },
          });
        }
      }

      await recordAuditLog(tx, {
        propertyId: user.propertyId,
        actorId: user.id,
        actorRole: user.role,
        action: "FAMILY_ACCOUNT_UPDATED",
        entityType: "UserProfile",
        entityId: target.id,
        newValues: body,
      });
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError(error, "admin/family/[id]/patch");
  }
}
