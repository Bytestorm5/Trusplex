/**
 * Static manifest: the capability implemented, the declared extensions,
 * the catalog card, the config the setup form must collect, and the smart
 * credential-setup guide.
 *
 * EUIPO's developer portal only shows the Apps section after sign-in — an
 * unauthenticated deep path bounces to site search — so the link lands on
 * the portal itself and the instructions carry the rest. `prefilled:
 * false`, honestly: it is the right building, not the right desk (the UI
 * must never promise more than the manifest can build).
 */

import {
  type Capability,
  type ConnectorManifest,
  type CredentialSetupLink,
  asConnectorId,
} from "@trusplex/kernel";
import { TRADEMARK_SEARCH } from "@trusplex/capability-trademark-search";
import { trademarkSearchExtensionDeclarations } from "./trademark-search/extensions.js";
import { EUIPO_API_BASE } from "./core/client.js";
import { EUIPO_AUTH_BASE } from "./core/auth.js";

const DEVELOPER_PORTAL = "https://dev.euipo.europa.eu/";

function createCredentialUrl(
  capabilities: readonly Capability[],
): CredentialSetupLink | null {
  if (!capabilities.includes(TRADEMARK_SEARCH)) return null;
  return {
    url: DEVELOPER_PORTAL,
    prefilled: false,
    note: "Sign in, register an application under Apps (it is issued the Client ID and Client Secret), then subscribe it to the Trademark Search API product — sandbox subscriptions activate instantly; production ones wait on EUIPO approval.",
  };
}

export const euipoManifest: ConnectorManifest = {
  id: asConnectorId("euipo"),
  displayName: "EUIPO",
  capabilities: [TRADEMARK_SEARCH],
  linkedWrites: [],
  extensions: {
    [TRADEMARK_SEARCH]: trademarkSearchExtensionDeclarations,
  },
  credentialKinds: ["key_pair"],
  credentialLabels: {
    keyId: "Client ID",
    secret: "Client secret",
  },
  configFields: [
    {
      key: "apiBaseUrl",
      label: "API base URL",
      kind: "url",
      placeholder: EUIPO_API_BASE,
      hint: "Sandbox: https://api-sandbox.euipo.europa.eu — a sandbox app screens a frozen snapshot of the register.",
    },
    {
      key: "authBaseUrl",
      label: "Token endpoint base URL",
      kind: "url",
      placeholder: EUIPO_AUTH_BASE,
      hint: "Sandbox: https://auth-sandbox.euipo.europa.eu/oidc — the sandbox portal is a separate auth realm.",
    },
  ],
  catalog: {
    description:
      "Trade mark screening against the European Union register: term hits and matched marks over EUIPO's Trademark Search API, behind developer-portal client credentials.",
    vendorUrl: "https://euipo.europa.eu",
    docsUrl: "https://dev.euipo.europa.eu/getting-started",
  },
  credentialSetup: {
    instructions: [
      "Credentials come from an application registered in the EUIPO developer portal, under Apps.",
      "Subscribe the application to the Trademark Search API product — sandbox activates instantly, production waits on EUIPO approval.",
      "The Client ID and Client Secret are verified against EUIPO's token endpoint before anything is stored.",
    ],
    createCredentialUrl,
  },
};
