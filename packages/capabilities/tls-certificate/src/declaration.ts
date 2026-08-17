/** Feature flags a tls_certificate declaration may claim (spec §8.3). */

export const TLS_CERTIFICATE_FEATURES = {
  /** `checkCertificate` answers with the served certificate. Mandatory. */
  check: "check",
  /** The source verifies chain trust (`chainTrusted` is never null). */
  trust: "trust",
} as const;

export type TlsCertificateFeature =
  (typeof TLS_CERTIFICATE_FEATURES)[keyof typeof TLS_CERTIFICATE_FEATURES];
