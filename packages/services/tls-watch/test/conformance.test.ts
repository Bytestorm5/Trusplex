import { describe, expect, it } from "vitest";
import { type ConnectorInstance, ValidationError } from "@trusplex/kernel";
import {
  TLS_CERTIFICATE,
  type TlsCertificateCapability,
} from "@trusplex/capability-tls-certificate";
import { runTlsCertificateConformance } from "@trusplex/capability-tls-certificate/testing";
import { createTlsWatchService } from "../src/index.js";
import { FakeProbe, certificateFixture, makeCtx } from "./fake-probe.js";

const makeWatcher = (probe: FakeProbe): ConnectorInstance =>
  createTlsWatchService(probe).create(makeCtx({ accountId: "acct_tls_test" }));

const certificatesOf = (instance: ConnectorInstance): TlsCertificateCapability =>
  instance.capability(TLS_CERTIFICATE) as TlsCertificateCapability;

runTlsCertificateConformance("trusplex-tls (fake handshake)", {
  async make() {
    const probe = new FakeProbe();
    probe.serve("acme.dev", certificateFixture());
    return {
      instance: makeWatcher(probe),
      servedHost: "acme.dev",
      unreachableHost: "nothing.listens.example",
    };
  },
});

describe("tls watch specifics", () => {
  it("reports the served certificate verbatim, stamped by the injected clock", async () => {
    const probe = new FakeProbe();
    probe.serve("acme.dev", certificateFixture());
    const observed = await certificatesOf(makeWatcher(probe)).checkCertificate(
      "ACME.dev",
    );

    expect(observed.core).toMatchObject({
      host: "acme.dev", // lowercased before the dial
      port: 443,
      issuer: "Let's Encrypt",
      notAfter: "2026-09-29T00:00:00.000Z",
      chainTrusted: true,
      trustError: null,
      checkedAt: "2026-08-17T12:00:00.000Z",
    });
    expect(probe.dialled).toEqual(["acme.dev:443"]);
  });

  it("reports an untrusted chain beside the certificate, never as a failure", async () => {
    const probe = new FakeProbe();
    probe.serve(
      "self.signed.example",
      certificateFixture({
        chainTrusted: false,
        trustError: "SELF_SIGNED_CERT_IN_CHAIN",
      }),
    );
    const observed = await certificatesOf(makeWatcher(probe)).checkCertificate(
      "self.signed.example",
    );
    expect(observed.core.chainTrusted).toBe(false);
    expect(observed.core.trustError).toBe("SELF_SIGNED_CERT_IN_CHAIN");
  });

  it("refuses anything that is not a dialable hostname", async () => {
    const probe = new FakeProbe();
    const certificates = certificatesOf(makeWatcher(probe));
    await expect(
      certificates.checkCertificate("https://acme.dev/path"),
    ).rejects.toThrow(ValidationError);
    await expect(certificates.checkCertificate("*.acme.dev")).rejects.toThrow(
      ValidationError,
    );
    await expect(
      certificates.checkCertificate("acme.dev", { port: 0 }),
    ).rejects.toThrow(ValidationError);
    expect(probe.dialCount).toBe(0);
  });
});
