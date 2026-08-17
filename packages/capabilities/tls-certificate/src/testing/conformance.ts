/**
 * The tls_certificate conformance suite. Every implementation — the
 * in-house handshake watcher and any future keyed Connection (a hosted
 * certificate-monitoring API) — runs this against recorded fixtures; the
 * registry cannot tell them apart, so neither can the suite (spec §3).
 */

import { describe, expect, it } from "vitest";
import { type ConnectorInstance, parseUrn } from "@trusplex/kernel";
import {
  TLS_CERTIFICATE,
  type TlsCertificateCapability,
} from "../operations.js";
import { TLS_CERTIFICATE_FEATURES } from "../declaration.js";
import { tlsCertificateCoreSchema } from "../schema.js";

export interface TlsCertificateConformanceContext {
  instance: ConnectorInstance;
  /** A hostname the fixtures answer with a certificate. */
  servedHost: string;
  /** A hostname the fixtures cannot complete a handshake with. */
  unreachableHost: string;
}

export interface TlsCertificateConformanceHarness {
  make(): Promise<TlsCertificateConformanceContext>;
}

const certificatesOf = (
  instance: ConnectorInstance,
): TlsCertificateCapability => {
  const impl = instance.capability(TLS_CERTIFICATE);
  expect(impl).not.toBeNull();
  return impl as TlsCertificateCapability;
};

export function runTlsCertificateConformance(
  name: string,
  harness: TlsCertificateConformanceHarness,
): void {
  describe(`tls_certificate conformance — ${name}`, () => {
    it("declares recognised features", async () => {
      const { instance } = await harness.make();
      const declaration = await instance.declare(TLS_CERTIFICATE);
      expect(declaration.capability).toBe(TLS_CERTIFICATE);
      const known = new Set<string>(Object.values(TLS_CERTIFICATE_FEATURES));
      for (const feature of declaration.supports) {
        expect(known).toContain(feature);
      }
      // A source that cannot observe a certificate is not a certificate source.
      expect(declaration.supports).toContain(TLS_CERTIFICATE_FEATURES.check);
    });

    it("answers a served host with a full envelope", async () => {
      const { instance, servedHost } = await harness.make();
      const observed = await certificatesOf(instance).checkCertificate(servedHost);
      tlsCertificateCoreSchema.parse(observed.core);
      expect(observed.core.host).toBe(servedHost);
      expect(observed.raw, "raw is never optional (spec §5)").toBeDefined();
      expect(parseUrn(observed.urn).capability).toBe(TLS_CERTIFICATE);
      expect(parseUrn(observed.urn).accountId).toBe(instance.accountId);
      // A validity window runs forward — a certificate that expires before
      // it begins is a mapping bug, not a vendor quirk.
      expect(new Date(observed.core.notAfter).getTime()).toBeGreaterThan(
        new Date(observed.core.notBefore).getTime(),
      );
    });

    it("verifies trust when it claims to", async () => {
      const { instance, servedHost } = await harness.make();
      const declaration = await instance.declare(TLS_CERTIFICATE);
      if (!declaration.supports.includes(TLS_CERTIFICATE_FEATURES.trust)) {
        return; // honestly undeclared — chainTrusted may be null
      }
      const observed = await certificatesOf(instance).checkCertificate(servedHost);
      expect(observed.core.chainTrusted).not.toBeNull();
    });

    it("throws for an unreachable host — an observation is never invented", async () => {
      const { instance, unreachableHost } = await harness.make();
      await expect(
        certificatesOf(instance).checkCertificate(unreachableHost),
      ).rejects.toThrow();
    });
  });
}
