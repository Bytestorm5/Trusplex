/**
 * Static manifest: capabilities implemented, linked writes declared,
 * extension schemas (spec §7.1). `linkedWrites` is empty in this slice —
 * when edge_proxy lands, the `proxied` coupling is declared HERE and
 * resolved by the engine, never by dns/ importing edge-proxy/ (spec §7.2).
 */

import { type ConnectorManifest, asConnectorId } from "@trusplex/kernel";
import { DNS } from "@trusplex/capability-dns";
import { DOMAIN_REGISTRATION } from "@trusplex/capability-domain-registration";
import { dnsExtensionDeclarations } from "./dns/extensions.js";

export const cloudflareManifest: ConnectorManifest = {
  id: asConnectorId("cloudflare"),
  displayName: "Cloudflare",
  capabilities: [DNS, DOMAIN_REGISTRATION],
  linkedWrites: [],
  extensions: {
    [DNS]: dnsExtensionDeclarations,
    [DOMAIN_REGISTRATION]: [],
  },
  credentialKinds: ["api_token", "email_key"],
};
