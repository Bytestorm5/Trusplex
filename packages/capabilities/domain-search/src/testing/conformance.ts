/**
 * The domain_search conformance suite. An in-house service passes the same
 * kind of suite a vendor connector does — T4 services are structurally
 * connectors whose vendor happens to be us (spec §3).
 */

import { describe, expect, it } from "vitest";
import { type ConnectorInstance, parseUrn } from "@trusplex/kernel";
import { DOMAIN_SEARCH, type DomainSearchCapability } from "../operations.js";
import { DOMAIN_SEARCH_FEATURES } from "../declaration.js";
import {
  availabilitySignalSchema,
  nameCandidateSchema,
  trademarkSignalSchema,
  webPresenceSignalSchema,
} from "../schema.js";

export interface DomainSearchConformanceHarness {
  make(): Promise<{
    instance: ConnectorInstance;
    /** A domain the fixtures answer as registered. */
    registeredDomain: string;
    /** A domain the fixtures answer as available. */
    availableDomain: string;
  }>;
}

const searchOf = (instance: ConnectorInstance): DomainSearchCapability => {
  const impl = instance.capability(DOMAIN_SEARCH);
  expect(impl).not.toBeNull();
  return impl as DomainSearchCapability;
};

export function runDomainSearchConformance(
  name: string,
  harness: DomainSearchConformanceHarness,
): void {
  describe(`domain_search conformance — ${name}`, () => {
    it("declares recognised features", async () => {
      const { instance } = await harness.make();
      const declaration = await instance.declare(DOMAIN_SEARCH);
      expect(declaration.capability).toBe(DOMAIN_SEARCH);
      const known = new Set<string>(Object.values(DOMAIN_SEARCH_FEATURES));
      for (const feature of declaration.supports) {
        expect(known).toContain(feature);
      }
    });

    it("suggests deterministic, schema-valid candidates", async () => {
      const { instance } = await harness.make();
      const search = searchOf(instance);
      const query = {
        base: "trusplex",
        tlds: ["com", "dev"],
        variants: true,
        limit: 12,
      };
      const first = await search.suggest(query);
      const second = await search.suggest(query);
      expect(first.length).toBeGreaterThan(0);
      expect(first.length).toBeLessThanOrEqual(12);
      expect(second).toEqual(first);
      for (const candidate of first) {
        nameCandidateSchema.parse(candidate);
      }
      expect(first.some((c) => c.domain === "trusplex.com")).toBe(true);
    });

    it("answers availability with enveloped, schema-valid signals", async () => {
      const { instance, registeredDomain, availableDomain } =
        await harness.make();
      const search = searchOf(instance);

      const taken = await search.checkAvailability(registeredDomain);
      availabilitySignalSchema.parse(taken.core);
      expect(taken.core.verdict).toBe("registered");
      expect(taken.raw).toBeDefined();
      expect(parseUrn(taken.urn).capability).toBe(DOMAIN_SEARCH);

      const free = await search.checkAvailability(availableDomain);
      availabilitySignalSchema.parse(free.core);
      expect(free.core.verdict).toBe("available");
    });

    it("reports web presence and trademark signals without throwing on gaps", async () => {
      const { instance, registeredDomain } = await harness.make();
      const search = searchOf(instance);

      const presence = await search.webPresence(registeredDomain);
      webPresenceSignalSchema.parse(presence.core);

      const trademark = await search.trademark("trusplex");
      trademarkSignalSchema.parse(trademark.core);
      // `unchecked` is an honest answer when no registry source is configured;
      // an implementation must never fabricate `clear`.
      expect(["hits", "clear", "unchecked"]).toContain(trademark.core.status);
    });
  });
}
