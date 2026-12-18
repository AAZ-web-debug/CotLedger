import path from "node:path";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

async function main() {
  const dataDir = path.resolve(
    process.cwd(),
    process.env.LOCAL_PG_DATA_DIR || ".local-pgdata"
  );
  fs.mkdirSync(dataDir, { recursive: true });

  const port = Number(process.env.LOCAL_PG_PORT || 5432);
  const host = process.env.LOCAL_PG_HOST || "127.0.0.1";

  const db = new PGlite(dataDir);
  await db.waitReady;

  const server = new PGLiteSocketServer({
    db,
    host,
    port,
    maxConnections: 25,
  });

  await server.start();
  console.log(`[local-db] PostgreSQL-compatible PGlite server listening on ${host}:${port} (data: ${dataDir})`);

  const shutdown = async () => {
    console.log("[local-db] Shutting down...");
    await server.stop();
    await db.close();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[local-db] Failed to start:", err);
  process.exit(1);
});
