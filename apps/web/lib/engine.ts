import "server-only";
import { join } from "node:path";
import {
  createEngine,
  databaseConfigFrom,
  type TrusplexEngine,
} from "@trusplex/engine";

/**
 * One engine per process, survives HMR. Apps read the environment; the
 * engine receives options (spec §10).
 */
const globalRef = globalThis as unknown as {
  __trusplexEngine?: Promise<TrusplexEngine>;
};

export function engine(): Promise<TrusplexEngine> {
  if (!globalRef.__trusplexEngine) {
    const dataDir =
      process.env["TRUSPLEX_DATA_DIR"] ??
      join(process.cwd(), "..", "..", "data");
    globalRef.__trusplexEngine = createEngine({
      dataDir,
      database: databaseConfigFrom(process.env["TRUSPLEX_DATABASE_URL"]),
      ...(process.env["TRUSPLEX_MASTER_KEY"]
        ? { masterKeyHex: process.env["TRUSPLEX_MASTER_KEY"] }
        : {}),
    });
  }
  return globalRef.__trusplexEngine;
}
