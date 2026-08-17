/**
 * The Core TlsCertificate (spec §6). Core is the portable, guaranteed layer
 * of the envelope: what any observer of a live TLS endpoint can state about
 * the certificate it was served. Anything observer-specific (a vendor's
 * grade, chain details, CT log evidence) lives in `ext.<connector>.*`,
 * declared by JSON Schema in the connector manifest.
 *
 * Honesty rule, same as service_status: a source that could not complete a
 * handshake THROWS — it never fabricates a certificate, and `chainTrusted`
 * is null when the source cannot verify trust, never a guessed true.
 */

import { z } from "zod";

export const tlsCertificateCoreSchema = z.object({
  /** Hostname the observation was made against (SNI name). */
  host: z.string().min(1),
  /** TCP port the handshake used; 443 unless the caller says otherwise. */
  port: z.number().int().positive(),
  /** Subject common name, or null when the certificate carries none. */
  subject: z.string().nullable(),
  /** Issuer display name (organisation or CN), or null when unreadable. */
  issuer: z.string().nullable(),
  /** DNS names the certificate covers (subject alternative names). */
  altNames: z.array(z.string()),
  /** Validity window, ISO-8601. */
  notBefore: z.string().min(1),
  notAfter: z.string().min(1),
  /**
   * Whether the served chain verified against the observer's trust store.
   * null = this source cannot verify trust (reported, never invented).
   */
  chainTrusted: z.boolean().nullable(),
  /** The verification failure, in the observer's words, when chainTrusted is false. */
  trustError: z.string().nullable(),
  /** When the observation was made — ISO-8601 from the injected clock. */
  checkedAt: z.string().min(1),
});
export type TlsCertificateCore = z.infer<typeof tlsCertificateCoreSchema>;
