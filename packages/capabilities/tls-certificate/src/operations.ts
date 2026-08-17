/**
 * Verb signatures every tls_certificate implementation must satisfy
 * (spec §6). One verb: observe the certificate a host is serving right
 * now. The capability answers "what certificate is live?" — inventorying
 * certificates a vendor *manages* is a different, future contract.
 */

import {
  type Capability,
  type Resource,
  asCapability,
} from "@trusplex/kernel";
import type { TlsCertificateCore } from "./schema.js";

export const TLS_CERTIFICATE: Capability = asCapability("tls_certificate");

/** URN resource types used by this capability. */
export const TLS_CERTIFICATE_RESOURCE = {
  certificate: "certificate",
} as const;

export interface TlsCertificateCapability {
  /**
   * Observe the certificate `host` serves. Throws a kernel-taxonomy error
   * when the host cannot be reached or refuses TLS — an observation is a
   * fact, never a fabrication.
   */
  checkCertificate(
    host: string,
    options?: { port?: number },
  ): Promise<Resource<TlsCertificateCore>>;
}
