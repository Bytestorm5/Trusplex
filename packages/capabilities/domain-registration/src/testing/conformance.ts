/**
 * The domain_registration conformance suite (spec §6). The declaration/
 * behaviour consistency test is the heart of it: a connector that cannot
 * register (Cloudflare's registrar API takes no new registrations) must say
 * so in `declare()` AND throw UnsupportedError — the UI grays out from the
 * former, and the agent surface learns from the latter.
 */

import { describe, expect, it } from "vitest";
import {
  type ConnectorInstance,
  UnsupportedError,
  parseUrn,
} from "@trusplex/kernel";
import {
  DOMAIN_REGISTRATION,
  type DomainRegistrationCapability,
} from "../operations.js";
import {
  DOMAIN_REGISTRATION_FEATURES,
  type DomainRegistrationFeature,
} from "../declaration.js";
import { registeredDomainCoreSchema } from "../schema.js";

export interface DomainRegistrationConformanceContext {
  readonly instance: ConnectorInstance;
  /** A domain the fixture account is guaranteed to hold, or null when the account holds none. */
  readonly heldDomain: string | null;
}

export interface DomainRegistrationConformanceHarness {
  make(): Promise<DomainRegistrationConformanceContext>;
}

const regOf = (instance: ConnectorInstance): DomainRegistrationCapability => {
  const impl = instance.capability(DOMAIN_REGISTRATION);
  expect(
    impl,
    "connector claims domain_registration but capability() returned null",
  ).not.toBeNull();
  return impl as DomainRegistrationCapability;
};

export function runDomainRegistrationConformance(
  name: string,
  harness: DomainRegistrationConformanceHarness,
): void {
  describe(`domain_registration conformance — ${name}`, () => {
    it("declares recognised features only", async () => {
      const { instance } = await harness.make();
      const declaration = await instance.declare(DOMAIN_REGISTRATION);
      expect(declaration.capability).toBe(DOMAIN_REGISTRATION);
      const known = new Set<string>(
        Object.values(DOMAIN_REGISTRATION_FEATURES),
      );
      for (const feature of declaration.supports) {
        expect(known, `undeclared feature name: ${feature}`).toContain(feature);
      }
    });

    it("lists held domains as well-formed envelopes", async () => {
      const { instance, heldDomain } = await harness.make();
      const declaration = await instance.declare(DOMAIN_REGISTRATION);
      if (!declaration.supports.includes(DOMAIN_REGISTRATION_FEATURES.domainList)) {
        return;
      }
      const reg = regOf(instance);
      const domains = await reg.listDomains();
      for (const domain of domains) {
        registeredDomainCoreSchema.parse(domain.core);
        expect(domain.raw).toBeDefined();
        expect(domain.meta.accountId).toBe(instance.accountId);
        expect(parseUrn(domain.urn).capability).toBe(DOMAIN_REGISTRATION);
      }
      if (heldDomain) {
        expect(domains.some((d) => d.core.domain === heldDomain)).toBe(true);
      }
    });

    it("keeps declaration and behaviour consistent across every verb", async () => {
      const { instance, heldDomain } = await harness.make();
      const declaration = await instance.declare(DOMAIN_REGISTRATION);
      const supported = new Set<string>(declaration.supports);
      const reg = regOf(instance);

      const calls: Array<[DomainRegistrationFeature, () => Promise<unknown>]> = [
        [DOMAIN_REGISTRATION_FEATURES.domainList, () => reg.listDomains()],
        [
          DOMAIN_REGISTRATION_FEATURES.domainGet,
          () => reg.getDomain(heldDomain ?? "example.com"),
        ],
        [
          DOMAIN_REGISTRATION_FEATURES.availabilityCheck,
          () => reg.checkAvailability("trusplex-conformance-probe.com"),
        ],
        [
          DOMAIN_REGISTRATION_FEATURES.register,
          () =>
            reg.register({
              domain: "trusplex-conformance-probe.com",
              years: 1,
              autoRenew: false,
            }),
        ],
      ];

      for (const [feature, call] of calls) {
        if (supported.has(feature)) {
          // Supported verbs may fail for other reasons, but never with UnsupportedError.
          try {
            await call();
          } catch (error) {
            expect(
              error,
              `${feature} is declared supported but threw UnsupportedError`,
            ).not.toBeInstanceOf(UnsupportedError);
          }
        } else {
          await expect(call(), `${feature} is undeclared and must throw UnsupportedError`).rejects.toBeInstanceOf(UnsupportedError);
        }
      }
    });
  });
}
