/**
 * Static manifest: the capability implemented, the declared extensions,
 * the catalog card, the config the setup form must collect, and the smart
 * credential-setup deep link.
 *
 * USPTO's API key manager is a real page at a stable address, so the
 * "create a credential" button lands exactly where the key is generated —
 * but the manager takes no querystring and USPTO keys carry no scopes, so
 * the link is honestly `prefilled: false`: it is the right page, not a
 * pre-scoped one (the UI must never promise more than the manifest can
 * build).
 */

import {
  type Capability,
  type ConnectorManifest,
  type CredentialSetupLink,
  asConnectorId,
} from "@trusplex/kernel";
import { TRADEMARK_SEARCH } from "@trusplex/capability-trademark-search";
import { trademarkSearchExtensionDeclarations } from "./trademark-search/extensions.js";
import { USPTO_GATEWAY_BASE, USPTO_SEARCH_BASE } from "./core/client.js";

const KEY_MANAGER = "https://account.uspto.gov/api-manager/";

function createCredentialUrl(
  capabilities: readonly Capability[],
): CredentialSetupLink | null {
  if (!capabilities.includes(TRADEMARK_SEARCH)) return null;
  return {
    url: KEY_MANAGER,
    prefilled: false,
    note: "USPTO keys carry no scopes and the key manager takes no prefill — sign in with your USPTO.gov account and generate the API key; one key covers everything this connector does.",
  };
}

export const usptoManifest: ConnectorManifest = {
  id: asConnectorId("uspto"),
  displayName: "USPTO",
  capabilities: [TRADEMARK_SEARCH],
  linkedWrites: [],
  extensions: {
    [TRADEMARK_SEARCH]: trademarkSearchExtensionDeclarations,
  },
  credentialKinds: ["api_token"],
  credentialLabels: {
    apiToken: "USPTO.gov API key",
  },
  configFields: [
    {
      key: "gatewayBaseUrl",
      label: "Gateway base URL",
      kind: "url",
      placeholder: USPTO_GATEWAY_BASE,
      hint: "The keyed TSDR enterprise gateway — where the API key is verified.",
    },
    {
      key: "searchBaseUrl",
      label: "Search base URL",
      kind: "url",
      placeholder: USPTO_SEARCH_BASE,
      hint: "The register's search system — where term screens are answered.",
    },
  ],
  catalog: {
    description:
      "Trademark screening against the United States federal register: term hits and matched marks from the USPTO's own search system, behind a USPTO.gov API key.",
    vendorUrl: "https://www.uspto.gov",
    docsUrl: "https://developer.uspto.gov/api-catalog",
  },
  credentialSetup: {
    instructions: [
      "The key is tied to a USPTO.gov account — sign in, or create one for free.",
      "Generate the API key in the key manager; issuance is instant and unscoped.",
      "The key is verified against the USPTO gateway before anything is stored.",
    ],
    createCredentialUrl,
  },
};
