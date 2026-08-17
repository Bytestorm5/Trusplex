import { describe, expect, it } from "vitest";
import {
  TLS_CERTIFICATE,
  type TlsCertificateCapability,
} from "@trusplex/capability-tls-certificate";
import { createTlsWatchService } from "../src/index.js";
import { CountingLimiter, FakeProbe, certificateFixture, makeCtx } from "./fake-probe.js";

describe("multi-instance isolation (spec §8.1)", () => {
  it("two instances share no state and mint account-scoped URNs", async () => {
    const probe = new FakeProbe();
    probe.serve("acme.dev", certificateFixture());
    const service = createTlsWatchService(probe);

    const limiterA = new CountingLimiter();
    const limiterB = new CountingLimiter();
    const a = service.create(makeCtx({ accountId: "acct_a", limiter: limiterA }));
    const b = service.create(makeCtx({ accountId: "acct_b", limiter: limiterB }));

    const certA = await (
      a.capability(TLS_CERTIFICATE) as TlsCertificateCapability
    ).checkCertificate("acme.dev");
    const certB = await (
      b.capability(TLS_CERTIFICATE) as TlsCertificateCapability
    ).checkCertificate("acme.dev");

    expect(certA.core).toEqual(certB.core);
    expect(certA.urn).not.toBe(certB.urn);
    expect(certA.urn).toContain("acct_a");
    expect(certB.urn).toContain("acct_b");
    expect(limiterA.acquired).toBe(1);
    expect(limiterB.acquired).toBe(1);
  });
});
