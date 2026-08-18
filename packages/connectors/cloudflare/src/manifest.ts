/**
 * Static manifest: capabilities implemented, linked writes declared,
 * extension schemas (spec §7.1), catalog card content, and the smart
 * credential-setup guide. `linkedWrites` is empty in this slice — when
 * edge_proxy lands, the `proxied` coupling is declared HERE and resolved
 * by the engine, never by dns/ importing edge-proxy/ (spec §7.2).
 */

import {
  type Capability,
  type ConnectorManifest,
  type CredentialSetupLink,
  asConnectorId,
} from "@trusplex/kernel";
import { DNS } from "@trusplex/capability-dns";
import { DOMAIN_REGISTRATION } from "@trusplex/capability-domain-registration";
import { SERVICE_DEPLOYMENT } from "@trusplex/capability-service-deployment";
import { dnsExtensionDeclarations } from "./dns/extensions.js";
import { serviceDeploymentExtensionDeclarations } from "./service-deployment/extensions.js";

const TOKEN_PAGE = "https://dash.cloudflare.com/profile/api-tokens";

/**
 * Cloudflare's dashboard accepts deep links that open "Create Custom
 * Token" pre-scoped: `permissionGroupKeys` is a JSON array of
 * `{key, type}` permission groups and `name` prefills the token name.
 * We prefill the groups we are certain of (Zone Read + DNS Edit for the
 * dns capability); Registrar permissions have no documented prefill key,
 * so registration honestly falls back to a note.
 */
function createCredentialUrl(
  capabilities: readonly Capability[],
  options?: { tokenName?: string },
): CredentialSetupLink | null {
  const groups: Array<{ key: string; type: string }> = [];
  const manualSteps: string[] = [];

  if (capabilities.includes(DNS)) {
    groups.push({ key: "zone", type: "read" }, { key: "dns", type: "edit" });
  }
  if (capabilities.includes(SERVICE_DEPLOYMENT)) {
    groups.push({ key: "workers_scripts", type: "edit" });
  }
  if (capabilities.includes(DOMAIN_REGISTRATION)) {
    manualSteps.push(
      'add the account-level "Domain Registrar: Read/Edit" permissions by hand (Cloudflare has no prefill key for them)',
    );
  }

  if (groups.length === 0 && manualSteps.length === 0) return null;

  if (groups.length === 0) {
    return {
      url: TOKEN_PAGE,
      prefilled: false,
      note: `On the token page, ${manualSteps.join("; ")}.`,
    };
  }

  const url = new URL(TOKEN_PAGE);
  url.searchParams.set("permissionGroupKeys", JSON.stringify(groups));
  url.searchParams.set("name", options?.tokenName ?? "Trusplex");
  return {
    url: url.toString(),
    prefilled: true,
    ...(manualSteps.length > 0
      ? { note: `Before creating the token, ${manualSteps.join("; ")}.` }
      : {}),
  };
}

export const cloudflareManifest: ConnectorManifest = {
  id: asConnectorId("cloudflare"),
  displayName: "Cloudflare",
  capabilities: [DNS, DOMAIN_REGISTRATION, SERVICE_DEPLOYMENT],
  linkedWrites: [],
  extensions: {
    [DNS]: dnsExtensionDeclarations,
    [DOMAIN_REGISTRATION]: [],
    [SERVICE_DEPLOYMENT]: serviceDeploymentExtensionDeclarations,
  },
  credentialKinds: ["api_token", "email_key"],
  credentialLabels: {
    apiToken: "API token",
    email: "Account email",
  },
  configFields: [
    {
      key: "cloudflareAccountId",
      label: "Cloudflare account id",
      kind: "mono",
      hint: "Only needed when the token can see several accounts.",
    },
  ],
  catalog: {
    description:
      "DNS zones and records with the full write path, visibility into domains held at Cloudflare Registrar, and Workers deployments — versions, traffic, rollback with pre-apply safety checks, env vars.",
    vendorUrl: "https://www.cloudflare.com",
    icon: "cloudflare",
    docsUrl:
      "https://developers.cloudflare.com/fundamentals/api/get-started/create-token/",
  },
  credentialSetup: {
    instructions: [
      "Use a scoped API token, not the Global API Key.",
      "Scope the token to the zones Trusplex should manage.",
      "The token is verified against the Cloudflare API before anything is stored.",
    ],
    createCredentialUrl,
  },
};
