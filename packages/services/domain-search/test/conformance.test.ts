/**
 * The in-house service passes the same capability-shipped conformance suite
 * a vendor connector would — the load-bearing claim of spec §3/§12.
 */

import { runDomainSearchConformance } from "@trusplex/capability-domain-search/testing";
import {
  asAccountId,
  type Clock,
  type Logger,
  type RateLimiter,
} from "@trusplex/kernel";
import domainSearchService from "../src/index.js";
import { makeFakeRegistryFetch } from "./fake-registries.js";

const clock: Clock = { now: () => Date.UTC(2026, 7, 14, 12, 0, 0) };
const logger: Logger = { debug() {}, info() {}, warn() {}, error() {} };
const limiter: RateLimiter = { acquire: async () => {}, reportRetryAfter() {} };

runDomainSearchConformance("trusplex-search (recorded fixtures)", {
  make: async () => ({
    instance: domainSearchService.create({
      accountId: asAccountId("acct_search"),
      credentials: { kind: "none" },
      clock,
      logger,
      rateLimiter: limiter,
      fetch: makeFakeRegistryFetch({
        registered: new Map([
          ["example.com", { expiresAt: "2027-01-14T00:00:00Z" }],
        ]),
        delegated: new Set(["example.com"]),
      }),
    }),
    registeredDomain: "example.com",
    availableDomain: "trusplex-open-name.com",
  }),
});
