/**
 * The handshake seam. A TLS observation is a socket-level fact — it cannot
 * ride the injected `ctx.fetch` the way HTTP sources do — so the dial is
 * isolated behind this interface: the real Node implementation lives in
 * `node-probe.ts`, and tests (this package's and the engine's) substitute
 * a deterministic fake instead of listening sockets.
 */

export interface TlsProbeAnswer {
  /** Subject common name, or null when the certificate has none. */
  subject: string | null;
  /** Issuer display name (organisation or CN), or null when unreadable. */
  issuer: string | null;
  /** DNS names from the subject alternative name extension. */
  altNames: string[];
  /** Validity window, ISO-8601. */
  notBefore: string;
  notAfter: string;
  /** Whether the served chain verified against the local trust store. */
  chainTrusted: boolean;
  /** The verification failure, verbatim, when chainTrusted is false. */
  trustError: string | null;
  /** Untouched observation details — becomes the envelope's `raw`. */
  raw: unknown;
}

export interface TlsProbe {
  /**
   * Complete a TLS handshake with `host:port` (SNI = host) and report the
   * served certificate. Rejects with a kernel-taxonomy error when the host
   * cannot be reached or refuses TLS.
   */
  inspect(
    host: string,
    port: number,
    options: { timeoutMs: number; signal?: AbortSignal },
  ): Promise<TlsProbeAnswer>;
}
