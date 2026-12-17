import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

async function main() {
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const fullName = process.env.OWNER_NAME?.trim() || "Property Owner";
  const phone = process.env.OWNER_PHONE?.trim() || "";
  const password = process.env.OWNER_PASSWORD;

  if (!email) {
    console.error("Usage: OWNER_EMAIL=owner@example.com OWNER_NAME=\"Owner Name\" OWNER_PASSWORD=\"<strong-password>\" npm run owner:bootstrap");
    process.exit(1);
  }

  if (!password || password.length < 10) {
    console.error("OWNER_PASSWORD must be provided and at least 10 characters long.");
    process.exit(1);
  }

  const connectionString =
    process.env.DIRECT_URL ||
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@127.0.0.1:5432/cotledger?sslmode=disable";

  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const property = await prisma.property.findFirst();
    if (!property) {
      throw new Error("Property not seeded yet. Run `npm run db:seed` first.");
    }

    const existingOwner = await prisma.userProfile.findFirst({
      where: { role: "OWNER" },
    });
    if (existingOwner && existingOwner.email !== email) {
      throw new Error(
        `An owner account already exists (${existingOwner.email}). Use the admin UI or update directly if rotating.`
      );
    }

    let authUserId: string | null = null;

    if (process.env.AUTH_PROVIDER === "supabase" && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const { createClient } = await import("@supabase/supabase-js");
      const admin = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, role: "OWNER" },
      });
      if (error && !error.message.toLowerCase().includes("already")) {
        throw error;
      }
      if (data?.user) {
        authUserId = data.user.id;
      }
    }

    const profile = await prisma.userProfile.upsert({
      where: { email },
      update: {
        fullName,
        phone: phone || null,
        role: "OWNER",
        status: "ACTIVE",
        propertyId: property.id,
        ...(authUserId ? { authUserId } : {}),
      },
      create: {
        email,
        fullName,
        phone: phone || null,
        role: "OWNER",
        status: "ACTIVE",
        propertyId: property.id,
        authUserId,
      },
    });

    await prisma.localCredential.upsert({
      where: { userId: profile.id },
      update: {
        passwordHash: hashPassword(password),
        failedAttempts: 0,
        lockedUntil: null,
      },
      create: {
        userId: profile.id,
        passwordHash: hashPassword(password),
      },
    });

    await prisma.property.update({
      where: { id: property.id },
      data: {
        ownerName: fullName,
        ownerEmail: email,
        ...(phone ? { ownerPhone: phone } : {}),
      },
    });

    console.log(`[bootstrap-owner] Owner account ready for ${email} (id: ${profile.id}).`);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[bootstrap-owner] Error:", err);
  process.exit(1);
});
