import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handleRouteError, requireAuth } from "@/lib/auth/session";
import { assertPermission, PERMISSIONS } from "@/server/authorization/permissions";
import { localDateSchema } from "@/lib/validation/schemas";
import { localDateToUtcDate, utcDateToLocalDate } from "@/lib/dates/calendar";
import { recordAuditLog } from "@/server/services/audit/logger";

export async function GET() {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.VIEW_TENANTS);

    const complaints = await prisma.complaint.findMany({
      where: { propertyId: user.propertyId },
      include: {
        tenancy: {
          include: {
            tenant: { select: { fullLegalName: true, tenantCode: true } },
            currentBed: { select: { code: true } },
          },
        },
      },
      orderBy: [{ createdAt: "desc" }],
    });

    return NextResponse.json({
      complaints: complaints.map((c) => ({
        ...c,
        complaintDate: utcDateToLocalDate(c.complaintDate),
        tenantName: c.tenancy.tenant.fullLegalName,
        bedCode: c.tenancy.currentBed?.code ?? "VACATED",
      })),
    });
  } catch (error) {
    return handleRouteError(error, "complaints/get");
  }
}

const createSchema = z.object({
  tenancyId: z.string().uuid(),
  complaintDate: localDateSchema,
  source: z.enum(["ROOMMATE", "SOCIETY", "NEIGHBOUR", "OWNER", "FAMILY_MEMBER", "OTHER"]),
  category: z.enum([
    "NOISE",
    "CLEANLINESS",
    "MISCONDUCT",
    "DAMAGE",
    "SAFETY_CONCERN",
    "SOCIETY_RULE_VIOLATION",
    "OTHER",
  ]),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  description: z.string().trim().min(5).max(1000),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.MANAGE_COMPLAINTS);
    const body = createSchema.parse(await req.json());

    const created = await prisma.$transaction(async (tx) => {
      const tenancy = await tx.tenancy.findUniqueOrThrow({
        where: { id: body.tenancyId },
      });
      if (tenancy.propertyId !== user.propertyId) {
        throw new Error("Cross-property access forbidden");
      }

      const item = await tx.complaint.create({
        data: {
          propertyId: user.propertyId,
          tenancyId: tenancy.id,
          complaintDate: localDateToUtcDate(body.complaintDate),
          source: body.source,
          category: body.category,
          severity: body.severity,
          description: body.description,
          reportedById: user.id,
          status: "OPEN",
        },
      });

      await recordAuditLog(tx, {
        propertyId: user.propertyId,
        actorId: user.id,
        actorRole: user.role,
        action: "COMPLAINT_RECORDED",
        entityType: "Complaint",
        entityId: item.id,
        newValues: { severity: body.severity, category: body.category },
      });

      return item;
    });

    return NextResponse.json({ complaint: created }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, "complaints/post");
  }
}

const patchSchema = z.object({
  id: z.string().uuid(),
  status: z.enum([
    "OPEN",
    "UNDER_REVIEW",
    "WARNING_ISSUED",
    "RESOLVED",
    "TERMINATION_REQUESTED",
    "CLOSED",
  ]),
  actionTaken: z.string().trim().max(500).optional().nullable(),
  resolution: z.string().trim().max(500).optional().nullable(),
});

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    assertPermission(user, PERMISSIONS.MANAGE_COMPLAINTS);
    const body = patchSchema.parse(await req.json());

    const complaint = await prisma.complaint.findUniqueOrThrow({
      where: { id: body.id },
    });
    if (complaint.propertyId !== user.propertyId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.complaint.update({
        where: { id: complaint.id },
        data: {
          status: body.status,
          ...(body.actionTaken !== undefined ? { actionTaken: body.actionTaken } : {}),
          ...(body.resolution !== undefined ? { resolution: body.resolution } : {}),
        },
      });

      await recordAuditLog(tx, {
        propertyId: user.propertyId,
        actorId: user.id,
        actorRole: user.role,
        action: "COMPLAINT_UPDATED",
        entityType: "Complaint",
        entityId: complaint.id,
        previousValues: { status: complaint.status },
        newValues: { status: body.status, actionTaken: body.actionTaken },
      });

      return res;
    });

    return NextResponse.json({ complaint: updated });
  } catch (error) {
    return handleRouteError(error, "complaints/patch");
  }
}
