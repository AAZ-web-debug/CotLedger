import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { runRentGenerationJob } from "../src/server/services/billing/billing-service";

async function main() {
  const connectionString =
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@127.0.0.1:5432/cotledger?sslmode=disable";

  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const summary = await runRentGenerationJob(prisma, {
      triggeredBy: "CRON",
    });
    console.log("[billing:run] Completed:", JSON.stringify(summary));
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[billing:run] Failed:", err);
  process.exit(1);
});
