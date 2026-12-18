import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DocumentCategory, PrismaClient, VerificationStatus } from "@prisma/client";
import { fileTypeFromBuffer } from "file-type";
import { getEnv } from "@/lib/env";
import {
  AuthContextUser,
  assertPermission,
  hasPermission,
  PERMISSIONS,
  AuthorizationError,
} from "@/server/authorization/permissions";
import { addCalendarDays, localDateToUtcDate, LocalDateString, todayIST } from "@/lib/dates/calendar";
import { recordAuditLog } from "../audit/logger";

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const SENSITIVE_CATEGORIES = new Set<DocumentCategory>([
  "MASKED_AADHAAR",
  "ALT_IDENTITY_PROOF",
  "BIODATA",
  "RENTAL_AGREEMENT",
  "POLICE_VERIFICATION",
]);

export function isSensitiveDocumentCategory(category: DocumentCategory): boolean {
  return SENSITIVE_CATEGORIES.has(category);
}

function getLocalStorageRoot(): string {
  const dir = process.env.LOCAL_STORAGE_DIR || ".local-storage/documents";
  return path.resolve(process.cwd(), dir);
}

export function signLocalDownloadToken(
  documentId: string,
  expiresUnixSec: number
): string {
  const secret = process.env.APP_SECRET || "cotledger-fallback-secret-for-dev";
  return crypto
    .createHmac("sha256", secret)
    .update(`${documentId}:${expiresUnixSec}`)
    .digest("hex");
}

export function verifyLocalDownloadToken(
  documentId: string,
  expiresUnixSec: number,
  signatureHex: string
): boolean {
  if (!Number.isFinite(expiresUnixSec)) return false;
  if (Math.floor(Date.now() / 1000) > expiresUnixSec) {
    return false;
  }
  const expectedHex = signLocalDownloadToken(documentId, expiresUnixSec);
  const actualBuf = Buffer.from(signatureHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export async function uploadTenantDocument(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: {
    tenantId: string;
    tenancyId?: string | null;
    category: DocumentCategory;
    originalFileName: string;
    buffer: Buffer;
    maskedReference?: string | null;
    expiryDate?: LocalDateString | null;
    notes?: string | null;
  }
) {
  assertPermission(actor, PERMISSIONS.UPLOAD_DOCUMENT);

  const tenant = await prisma.tenant.findUniqueOrThrow({
    where: { id: input.tenantId },
  });
  if (tenant.propertyId !== actor.propertyId) {
    throw new AuthorizationError("Cross-property document upload is forbidden");
  }

  const policy = await prisma.rentalPolicyVersion.findFirst({
    where: { propertyId: actor.propertyId },
    orderBy: { versionNumber: "desc" },
  });
  const maxBytes = policy?.maxUploadBytes ?? 5 * 1024 * 1024;
  if (input.buffer.byteLength === 0 || input.buffer.byteLength > maxBytes) {
    throw new Error(
      `File size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB`
    );
  }

  // Validate actual file magic bytes — never trust file extension or client MIME alone
  const detected = await fileTypeFromBuffer(input.buffer);
  if (!detected || !ALLOWED_MIME_TYPES.has(detected.mime)) {
    throw new Error(
      "Unsupported or invalid file content. Allowed formats: PDF, JPEG, PNG, WebP."
    );
  }

  // Enforce masked reference only (last 4 digits)
  let cleanMaskedRef: string | null = null;
  if (input.maskedReference) {
    const digits = input.maskedReference.replace(/\D/g, "");
    if (digits.length > 4) {
      cleanMaskedRef = `XXXX-${digits.slice(-4)}`;
    } else if (digits.length > 0) {
      cleanMaskedRef = `XXXX-${digits.padStart(4, "X")}`;
    }
  }

  const safeExt = detected.ext === "jpeg" ? "jpg" : detected.ext;
  const storagePath = `${actor.propertyId}/${tenant.id}/${crypto.randomUUID()}.${safeExt}`;
  const env = getEnv();

  if (env.STORAGE_PROVIDER === "supabase") {
    const { createClient } = await import("@supabase/supabase-js");
    const supabase = createClient(
      env.NEXT_PUBLIC_SUPABASE_URL!,
      env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const { error } = await supabase.storage
      .from(env.SUPABASE_STORAGE_BUCKET)
      .upload(storagePath, input.buffer, {
        contentType: detected.mime,
        upsert: false,
      });

    if (error) {
      throw new Error(`Storage upload failed: ${error.message}`);
    }
  } else {
    const fullPath = path.join(getLocalStorageRoot(), storagePath);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, input.buffer);
  }

  const retentionDays = policy?.documentRetentionDays ?? 365;
  const retentionDate = addCalendarDays(todayIST(), retentionDays);

  return prisma.$transaction(async (tx) => {
    const doc = await tx.tenantDocument.create({
      data: {
        propertyId: actor.propertyId,
        tenantId: tenant.id,
        tenancyId: input.tenancyId ?? null,
        category: input.category,
        originalFileName: path.basename(input.originalFileName).slice(0, 140),
        storagePath,
        mimeType: detected.mime,
        fileSizeBytes: input.buffer.byteLength,
        maskedReference: cleanMaskedRef,
        verificationStatus: "PENDING_VERIFICATION",
        expiryDate: input.expiryDate ? localDateToUtcDate(input.expiryDate) : null,
        retentionDeleteAfter: localDateToUtcDate(retentionDate),
        notes: input.notes ?? null,
        uploadedById: actor.id,
      },
    });

    if (input.tenancyId) {
      if (input.category === "PHOTOGRAPH") {
        await tx.onboardingChecklist.updateMany({
          where: { tenancyId: input.tenancyId },
          data: { photoUploaded: true },
        });
      } else if (input.category === "BIODATA") {
        await tx.onboardingChecklist.updateMany({
          where: { tenancyId: input.tenancyId },
          data: { biodataCollected: true },
        });
      }
    }

    await recordAuditLog(tx, {
      propertyId: actor.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "DOCUMENT_UPLOADED",
      entityType: "TenantDocument",
      entityId: doc.id,
      newValues: {
        tenantId: tenant.id,
        category: input.category,
        mimeType: detected.mime,
        fileSizeBytes: input.buffer.byteLength,
      },
    });

    return doc;
  });
}

export async function createSignedDocumentAccessUrl(
  prisma: PrismaClient,
  actor: AuthContextUser,
  documentId: string,
  ttlSeconds = 60
): Promise<{ signedUrl: string; expiresAt: string; mimeType: string; fileName: string }> {
  assertPermission(actor, PERMISSIONS.VIEW_TENANTS);

  const doc = await prisma.tenantDocument.findUniqueOrThrow({
    where: { id: documentId },
  });

  if (doc.propertyId !== actor.propertyId) {
    throw new AuthorizationError("Cross-property document access is forbidden");
  }
  if (doc.deletedAt) {
    throw new Error("This document has been deleted under retention policy");
  }

  if (
    isSensitiveDocumentCategory(doc.category) &&
    !hasPermission(actor, PERMISSIONS.VIEW_SENSITIVE_DOCUMENTS)
  ) {
    throw new AuthorizationError(
      "Forbidden: you do not have permission to access sensitive identity documents"
    );
  }

  const env = getEnv();
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  await prisma.$transaction(async (tx) => {
    await recordAuditLog(tx, {
      propertyId: actor.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "DOCUMENT_SIGNED_URL_ISSUED",
      entityType: "TenantDocument",
      entityId: doc.id,
      newValues: { category: doc.category, ttlSeconds },
    });
  });

  if (env.STORAGE_PROVIDER === "supabase") {
    const { createClient } = await import("@supabase/supabase-js");
    const supabase = createClient(
      env.NEXT_PUBLIC_SUPABASE_URL!,
      env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );
    const { data, error } = await supabase.storage
      .from(env.SUPABASE_STORAGE_BUCKET)
      .createSignedUrl(doc.storagePath, ttlSeconds);
    if (error || !data?.signedUrl) {
      throw new Error(`Unable to issue signed URL: ${error?.message || "unknown error"}`);
    }
    return {
      signedUrl: data.signedUrl,
      expiresAt,
      mimeType: doc.mimeType,
      fileName: doc.originalFileName,
    };
  }

  const expiresUnixSec = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = signLocalDownloadToken(doc.id, expiresUnixSec);
  return {
    signedUrl: `/api/documents/${doc.id}/download?expires=${expiresUnixSec}&sig=${sig}`,
    expiresAt,
    mimeType: doc.mimeType,
    fileName: doc.originalFileName,
  };
}

export async function readLocalDocumentBytes(storagePath: string): Promise<Buffer> {
  const root = getLocalStorageRoot();
  const resolved = path.resolve(root, storagePath);
  if (!resolved.startsWith(root)) {
    throw new AuthorizationError("Invalid storage path");
  }
  return fs.readFile(resolved);
}

export async function verifyTenantDocument(
  prisma: PrismaClient,
  actor: AuthContextUser,
  input: {
    documentId: string;
    status: Extract<VerificationStatus, "VERIFIED" | "REJECTED">;
    rejectionReason?: string | null;
  }
) {
  assertPermission(actor, PERMISSIONS.VERIFY_DOCUMENT);

  return prisma.$transaction(async (tx) => {
    const doc = await tx.tenantDocument.findUniqueOrThrow({
      where: { id: input.documentId },
    });
    if (doc.propertyId !== actor.propertyId) {
      throw new AuthorizationError("Cross-property access forbidden");
    }

    const updated = await tx.tenantDocument.update({
      where: { id: doc.id },
      data: {
        verificationStatus: input.status,
        verifiedById: actor.id,
        verifiedAt: new Date(),
        rejectionReason: input.status === "REJECTED" ? input.rejectionReason ?? "Rejected" : null,
      },
    });

    if (input.status === "VERIFIED" && doc.tenancyId) {
      if (doc.category === "MASKED_AADHAAR" || doc.category === "ALT_IDENTITY_PROOF") {
        await tx.onboardingChecklist.updateMany({
          where: { tenancyId: doc.tenancyId },
          data: { identityVerified: true },
        });
      } else if (doc.category === "COMPANY_ID") {
        await tx.onboardingChecklist.updateMany({
          where: { tenancyId: doc.tenancyId },
          data: { companyIdVerified: true },
        });
      } else if (doc.category === "POLICE_VERIFICATION") {
        await tx.onboardingChecklist.updateMany({
          where: { tenancyId: doc.tenancyId },
          data: { policeVerificationDone: true },
        });
      }
    }

    await recordAuditLog(tx, {
      propertyId: actor.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "DOCUMENT_VERIFICATION_UPDATED",
      entityType: "TenantDocument",
      entityId: doc.id,
      newValues: { status: input.status },
      reason: input.rejectionReason ?? null,
    });

    return updated;
  });
}

export async function removeStoredDocumentFile(storagePath: string): Promise<void> {
  const env = getEnv();
  if (env.STORAGE_PROVIDER === "supabase") {
    const { createClient } = await import("@supabase/supabase-js");
    const supabase = createClient(
      env.NEXT_PUBLIC_SUPABASE_URL!,
      env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );
    const { error } = await supabase.storage
      .from(env.SUPABASE_STORAGE_BUCKET)
      .remove([storagePath]);
    if (error) {
      throw new Error(`Storage cleanup failed: ${error.message}`);
    }
  } else {
    const root = getLocalStorageRoot();
    const fullPath = path.resolve(root, storagePath);
    if (!fullPath.startsWith(root)) {
      throw new AuthorizationError("Invalid storage path");
    }
    try {
      await fs.unlink(fullPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
    }
  }
}

export async function deleteTenantDocument(
  prisma: PrismaClient,
  actor: AuthContextUser,
  documentId: string,
  reason: string
) {
  assertPermission(actor, PERMISSIONS.DELETE_DOCUMENT);

  const doc = await prisma.tenantDocument.findUniqueOrThrow({
    where: { id: documentId },
  });
  if (doc.propertyId !== actor.propertyId) {
    throw new AuthorizationError("Cross-property access forbidden");
  }

  await removeStoredDocumentFile(doc.storagePath).catch(() => {});

  return prisma.$transaction(async (tx) => {
    const updated = await tx.tenantDocument.update({
      where: { id: doc.id },
      data: {
        deletedAt: new Date(),
        deletedById: actor.id,
      },
    });

    await recordAuditLog(tx, {
      propertyId: actor.propertyId,
      actorId: actor.id,
      actorRole: actor.role,
      action: "DOCUMENT_DELETED",
      entityType: "TenantDocument",
      entityId: doc.id,
      newValues: { category: doc.category },
      reason,
    });

    return updated;
  });
}
