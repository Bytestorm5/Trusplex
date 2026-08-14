/**
 * The worker: a plain Node process that owns long-running work — today the
 * DNS propagation poller, next reconciliation passes and uptime checks
 * (spec §9.2). Apps read the environment; the engine never does.
 */

import { join } from "node:path";
import { createEngine, databaseConfigFrom } from "@trusplex/engine";

const TICK_INTERVAL_MS = Number(process.env["TRUSPLEX_WORKER_INTERVAL_MS"] ?? 15_000);

async function main(): Promise<void> {
  const dataDir =
    process.env["TRUSPLEX_DATA_DIR"] ?? join(process.cwd(), "..", "..", "data");
  const engine = await createEngine({
    dataDir,
    database: databaseConfigFrom(process.env["TRUSPLEX_DATABASE_URL"]),
    ...(process.env["TRUSPLEX_MASTER_KEY"]
      ? { masterKeyHex: process.env["TRUSPLEX_MASTER_KEY"] }
      : {}),
  });

  console.info(`[worker] up — data at ${dataDir}, ticking every ${TICK_INTERVAL_MS}ms`);

  let stopping = false;
  let inFlight: Promise<unknown> = Promise.resolve();

  const timer = setInterval(() => {
    if (stopping) return;
    inFlight = engine.jobs
      .tick()
      .then((checked) => {
        if (checked > 0) console.info(`[worker] ran ${checked} propagation check(s)`);
      })
      .catch((error) => console.error("[worker] tick failed", error));
  }, TICK_INTERVAL_MS);

  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.info(`[worker] ${signal} — draining`);
    clearInterval(timer);
    await inFlight;
    await engine.close();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
  console.error("[worker] fatal", error);
  process.exit(1);
});
