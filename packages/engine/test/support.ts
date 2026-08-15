/** Engine test helpers: temp data dirs, engines wired to the fake vendor. */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";
import { asCapability, type Connector, type FetchLike } from "@trusplex/kernel";
import { DNS } from "@trusplex/capability-dns";
import { DOMAIN_REGISTRATION } from "@trusplex/capability-domain-registration";
import domainSearchService from "@trusplex/service-domain-search";
import { createEngine, type TrusplexEngine } from "../src/index.js";
import { FakeVendor } from "./fake-connector.js";

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "trusplex-engine-test-"));
  dirs.push(dir);
  return dir;
}

export const quietLogger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};

/** A fetch that only serves the domain-search fake world (no vendor HTTP). */
export const unreachableFetch: FetchLike = async () =>
  new Response("{}", { status: 599 });

export const CAPS = {
  dns: DNS,
  registration: DOMAIN_REGISTRATION,
  search: asCapability("domain_search"),
};

export async function makeEngine(options: {
  dataDir?: string;
  vendor?: FakeVendor;
  fetch?: FetchLike;
  /** Replaces the default set entirely — for suites testing one connector. */
  connectors?: Connector[];
}): Promise<{ engine: TrusplexEngine; dataDir: string; vendor: FakeVendor }> {
  const dataDir = options.dataDir ?? tempDir();
  const vendor = options.vendor ?? new FakeVendor();
  const engine = await createEngine({
    dataDir,
    fetch: options.fetch ?? unreachableFetch,
    logger: quietLogger,
    connectors: options.connectors ?? [vendor.connector(), domainSearchService],
  });
  return { engine, dataDir, vendor };
}
