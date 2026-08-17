/**
 * The service_status conformance suite. Every implementation — the in-house
 * status watcher and any future keyed Connection (Downdetector Enterprise,
 * a hosted status API…) — runs this against recorded fixtures; the registry
 * cannot tell them apart, so neither can the suite (spec §3).
 */

import { describe, expect, it } from "vitest";
import { type ConnectorInstance, parseUrn } from "@trusplex/kernel";
import {
  SERVICE_STATUS,
  type ServiceStatusCapability,
} from "../operations.js";
import { SERVICE_STATUS_FEATURES } from "../declaration.js";
import {
  monitoredServiceCoreSchema,
  serviceStatusCoreSchema,
} from "../schema.js";

export interface ServiceStatusConformanceContext {
  instance: ConnectorInstance;
  /** A service id the fixtures answer as operational. */
  operationalService: string;
  /** A service id the fixtures answer as degraded or down. */
  disruptedService: string;
  /**
   * A term `searchServices` resolves to at least one candidate — required
   * when the declaration claims the `search` feature, ignored otherwise.
   */
  searchTerm?: string;
}

export interface ServiceStatusConformanceHarness {
  make(): Promise<ServiceStatusConformanceContext>;
}

const statusOf = (instance: ConnectorInstance): ServiceStatusCapability => {
  const impl = instance.capability(SERVICE_STATUS);
  expect(impl).not.toBeNull();
  return impl as ServiceStatusCapability;
};

export function runServiceStatusConformance(
  name: string,
  harness: ServiceStatusConformanceHarness,
): void {
  describe(`service_status conformance — ${name}`, () => {
    it("declares recognised features", async () => {
      const { instance } = await harness.make();
      const declaration = await instance.declare(SERVICE_STATUS);
      expect(declaration.capability).toBe(SERVICE_STATUS);
      const known = new Set<string>(Object.values(SERVICE_STATUS_FEATURES));
      for (const feature of declaration.supports) {
        expect(known).toContain(feature);
      }
      // A source that cannot answer status questions is not a status source.
      expect(declaration.supports).toContain(SERVICE_STATUS_FEATURES.status);
    });

    it("answers operational for a healthy service, with a full envelope", async () => {
      const { instance, operationalService } = await harness.make();
      const status = await statusOf(instance).currentStatus(operationalService);
      serviceStatusCoreSchema.parse(status.core);
      expect(status.core.level).toBe("operational");
      expect(status.core.service).toBe(operationalService);
      expect(status.raw, "raw is never optional (spec §5)").toBeDefined();
      expect(parseUrn(status.urn).capability).toBe(SERVICE_STATUS);
      expect(parseUrn(status.urn).accountId).toBe(instance.accountId);
    });

    it("reports a disruption as degraded or down — never operational, never invented", async () => {
      const { instance, disruptedService } = await harness.make();
      const status = await statusOf(instance).currentStatus(disruptedService);
      serviceStatusCoreSchema.parse(status.core);
      expect(["degraded", "down"]).toContain(status.core.level);
    });

    it("search candidates are answerable", async () => {
      const { instance, searchTerm } = await harness.make();
      const declaration = await instance.declare(SERVICE_STATUS);
      if (!declaration.supports.includes(SERVICE_STATUS_FEATURES.search)) {
        return; // honestly undeclared — nothing to test
      }
      expect(
        searchTerm,
        "harness must supply searchTerm when search is declared",
      ).toBeDefined();
      const candidates = await statusOf(instance).searchServices(searchTerm!);
      expect(candidates.length).toBeGreaterThan(0);
      for (const candidate of candidates) {
        monitoredServiceCoreSchema.parse(candidate.core);
        expect(candidate.raw).toBeDefined();
        expect(parseUrn(candidate.urn).accountId).toBe(instance.accountId);
      }
      // The contract: a returned candidate is a promise currentStatus works.
      const first = candidates[0]!;
      const status = await statusOf(instance).currentStatus(first.core.service);
      serviceStatusCoreSchema.parse(status.core);
    });
  });
}
