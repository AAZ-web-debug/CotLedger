import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prismaPool: Pool | undefined;
  prismaClient: PrismaClient | undefined;
};

function createPool(): Pool {
  const connectionString =
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@127.0.0.1:5432/cotledger?sslmode=disable";

  const isLocalSocket =
    connectionString.includes("127.0.0.1") || connectionString.includes("localhost");

  return new Pool({
    connectionString,
    max: isLocalSocket ? 1 : 10,
  });
}

export function getPrisma(): PrismaClient {
  if (!globalForPrisma.prismaClient) {
    const pool = globalForPrisma.prismaPool ?? createPool();
    globalForPrisma.prismaPool = pool;
    const adapter = new PrismaPg(pool);
    globalForPrisma.prismaClient = new PrismaClient({
      adapter,
      log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    });
  }
  return globalForPrisma.prismaClient;
}

export const prisma = getPrisma();
