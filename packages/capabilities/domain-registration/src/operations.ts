/**
 * Verb signatures for domain_registration (spec §6). Implementations that
 * cannot perform a verb over the current account/token MUST both omit the
 * feature from `declare()` and throw UnsupportedError from the verb — the
 * conformance suite checks the two stay consistent.
 */

import {
  type Capability,
  type Resource,
  type ResourceUrn,
  asCapability,
} from "@trusplex/kernel";
import type {
  DomainAvailabilityCore,
  RegisteredDomainCore,
  RegistrationRequest,
} from "./schema.js";

export const DOMAIN_REGISTRATION: Capability = asCapability(
  "domain_registration",
);

export const DOMAIN_REGISTRATION_RESOURCE = {
  domain: "domain",
  availability: "availability",
} as const;

export interface DomainRegistrationCapability {
  listDomains(): Promise<Resource<RegisteredDomainCore>[]>;
  /** null when this account does not hold the domain. */
  getDomain(domain: string): Promise<Resource<RegisteredDomainCore> | null>;
  checkAvailability(domain: string): Promise<Resource<DomainAvailabilityCore>>;
  register(
    request: RegistrationRequest,
  ): Promise<Resource<RegisteredDomainCore>>;
  setAutoRenew(
    domain: ResourceUrn,
    autoRenew: boolean,
  ): Promise<Resource<RegisteredDomainCore>>;
}
