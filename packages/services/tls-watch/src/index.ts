/**
 * The in-house tls_certificate source. Reading the certificate a hostname
 * serves needs a TLS handshake and no key, so per ADR-0009's reverse rule
 * this is engine infrastructure — instantiated at boot, invisible in the
 * Connections UI — implemented as a connector all the same: the factory
 * contract, lint rules, and the capability's conformance suite apply
 * unchanged, and a future keyed certificate-monitoring vendor implements
 * the very same contract as a Connection.
 */

import {
  type CapabilityDeclaration,
  type Capability,
  type Connector,
  type ConnectorInstance,
  type ConnectorManifest,
  type InstanceContext,
  type Resource,
  UnsupportedError,
  ValidationError,
  asConnectorId,
  makeUrn,
} from "@trusplex/kernel";
import {
  TLS_CERTIFICATE,
  TLS_CERTIFICATE_FEATURES,
  TLS_CERTIFICATE_RESOURCE,
  type TlsCertificateCapability,
  type TlsCertificateCore,
} from "@trusplex/capability-tls-certificate";
import type { TlsProbe } from "./probe.js";
import { nodeTlsProbe } from "./node-probe.js";

export type { TlsProbe, TlsProbeAnswer } from "./probe.js";
export { nodeTlsProbe } from "./node-probe.js";

const HANDSHAKE_TIMEOUT_MS = 10_000;
const DEFAULT_PORT = 443;

/** A dialable hostname: labels only — no scheme, no path, no wildcard. */
const HOSTNAME_PATTERN =
  /^(?:[a-zA-Z0-9_](?:[a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;

export const tlsWatchManifest: ConnectorManifest = {
  id: asConnectorId("trusplex-tls"),
  displayName: "Trusplex TLS watch (in-house)",
  capabilities: [TLS_CERTIFICATE],
  linkedWrites: [],
  extensions: { [TLS_CERTIFICATE]: [] },
  credentialKinds: ["none"],
  catalog: {
    description:
      "Reads the certificate a hostname is actually serving off a live TLS handshake — expiry, issuer, and chain trust, with no vendor in between.",
    builtIn: true,
  },
};

class TlsWatchInstance implements ConnectorInstance, TlsCertificateCapability {
  readonly connectorId = tlsWatchManifest.id;
  readonly accountId;
  private readonly ctx: InstanceContext;
  private readonly probe: TlsProbe;

  constructor(ctx: InstanceContext, probe: TlsProbe) {
    this.ctx = ctx;
    this.accountId = ctx.accountId;
    this.probe = probe;
  }

  async identify(): Promise<string | null> {
    return null; // in-house — no vendor-side account exists (spec §8.4)
  }

  async declare(capability: Capability): Promise<CapabilityDeclaration> {
    if (capability !== TLS_CERTIFICATE) {
      throw new UnsupportedError(`trusplex-tls does not implement ${capability}`);
    }
    return {
      capability: TLS_CERTIFICATE,
      supports: [
        TLS_CERTIFICATE_FEATURES.check,
        TLS_CERTIFICATE_FEATURES.trust,
      ],
      limits: {},
      notes: [
        "Certificates are observed from a live TLS handshake (SNI = the checked hostname) — what a browser would be served, not what a vendor's inventory says.",
        "Chain trust is verified against the local trust store; an expired or self-signed certificate is still reported, with the verdict beside it.",
      ],
    };
  }

  capability(capability: Capability): unknown {
    return capability === TLS_CERTIFICATE ? this : null;
  }

  // ── tls_certificate ───────────────────────────────────────────────

  async checkCertificate(
    host: string,
    options?: { port?: number },
  ): Promise<Resource<TlsCertificateCore>> {
    const name = host.trim().toLowerCase();
    if (!HOSTNAME_PATTERN.test(name)) {
      throw new ValidationError(
        `Not a dialable hostname: ${JSON.stringify(host)} — a bare name like api.example.com, no scheme, no wildcard`,
      );
    }
    const port = options?.port ?? DEFAULT_PORT;
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new ValidationError(`Not a TCP port: ${JSON.stringify(options?.port)}`);
    }

    await this.ctx.rateLimiter.acquire();
    const answer = await this.probe.inspect(name, port, {
      timeoutMs: HANDSHAKE_TIMEOUT_MS,
      ...(this.ctx.signal ? { signal: this.ctx.signal } : {}),
    });

    const core: TlsCertificateCore = {
      host: name,
      port,
      subject: answer.subject,
      issuer: answer.issuer,
      altNames: answer.altNames,
      notBefore: answer.notBefore,
      notAfter: answer.notAfter,
      chainTrusted: answer.chainTrusted,
      trustError: answer.trustError,
      checkedAt: this.now(),
    };
    return {
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: TLS_CERTIFICATE,
        resourceType: TLS_CERTIFICATE_RESOURCE.certificate,
        providerResourceId: `${name}:${port}`,
      }),
      core,
      ext: {},
      raw: answer.raw,
      meta: {
        accountId: this.ctx.accountId,
        connectorId: this.connectorId,
        fetchedAt: this.now(),
      },
    };
  }

  private now(): string {
    return new Date(this.ctx.clock.now()).toISOString();
  }
}

/**
 * Factory-of-factory for tests and engine tests: same connector, a
 * substituted handshake. The default export dials real sockets.
 */
export const createTlsWatchService = (probe: TlsProbe): Connector => ({
  id: tlsWatchManifest.id,
  manifest: tlsWatchManifest,
  create: (ctx: InstanceContext): ConnectorInstance =>
    new TlsWatchInstance(ctx, probe),
});

export const tlsWatchService: Connector = createTlsWatchService(nodeTlsProbe);
export default tlsWatchService;
