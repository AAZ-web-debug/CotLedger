import crypto from "node:crypto";
import { Prisma } from "@prisma/client";

type DbClient = Prisma.TransactionClient;

const SENSITIVE_KEYS = new Set([
  "password",
  "passwordHash",
  "token",
  "tokenHash",
  "secret",
  "mfaSecret",
  "aadhaar",
  "aadhaarNumber",
  "storagePath",
  "signedUrl",
  "accessToken",
  "refreshToken",
]);

function scrubSensitiveFields(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(scrubSensitiveFields);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = scrubSensitiveFields(v);
      }
    }
    return out;
  }
  return value;
}

export interface AuditEntryInput {
  propertyId?: string | null;
  actorId?: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  previousValues?: unknown;
  newValues?: unknown;
  reason?: string | null;
  approvalRef?: string | null;
  correlationId?: string;
}

export async function recordAuditLog(
  tx: DbClient,
  entry: AuditEntryInput
): Promise<void> {
  await tx.auditLog.create({
    data: {
      propertyId: entry.propertyId ?? null,
      actorId: entry.actorId ?? null,
      actorRole: entry.actorRole,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      previousValues:
        entry.previousValues !== undefined
          ? (scrubSensitiveFields(entry.previousValues) as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      newValues:
        entry.newValues !== undefined
          ? (scrubSensitiveFields(entry.newValues) as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      reason: entry.reason ?? null,
      approvalRef: entry.approvalRef ?? null,
      correlationId: entry.correlationId ?? crypto.randomUUID(),
    },
  });
}

export function logServerError(
  scope: string,
  error: unknown,
  meta?: Record<string, unknown>
): void {
  const message = error instanceof Error ? error.message : String(error);
  console.error(
    JSON.stringify({
      level: "error",
      timestamp: new Date().toISOString(),
      scope,
      message,
      ...(meta ? { meta: scrubSensitiveFields(meta) } : {}),
    })
  );
}
