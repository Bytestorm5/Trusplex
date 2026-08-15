/**
 * Static manifest: the capability implemented, the declared extensions,
 * the catalog card, the config the setup form must collect, and the smart
 * credential-setup deep link.
 *
 * GitHub's token page accepts `scopes` and `description` querystrings, so
 * "create a token" arrives pre-ticked for exactly what was selected —
 * `repo` for private repositories, `public_repo` when the operator only
 * wants the public ones.
 */

import {
  type Capability,
  type ConnectorManifest,
  type CredentialSetupLink,
  asConnectorId,
} from "@trusplex/kernel";
import { GIT_TRANSPORT } from "@trusplex/capability-git-transport";
import { gitTransportExtensionDeclarations } from "./git-transport/extensions.js";

const TOKEN_PAGE = "https://github.com/settings/tokens/new";

function createCredentialUrl(
  capabilities: readonly Capability[],
  options?: { tokenName?: string },
): CredentialSetupLink | null {
  if (!capabilities.includes(GIT_TRANSPORT)) return null;
  const url = new URL(TOKEN_PAGE);
  // `repo` is the smallest classic scope that can both list private
  // repositories and fetch them over HTTPS. Fine-grained tokens are better
  // but have no documented prefill, so the note says so instead of pretending.
  url.searchParams.set("scopes", "repo,read:org");
  url.searchParams.set("description", options?.tokenName ?? "Trusplex");
  return {
    url: url.toString(),
    prefilled: true,
    note: "Prefer a fine-grained token (Repository access → Contents: Read-only, Metadata: Read-only) if you want tighter scoping — GitHub offers no prefill for those, so create it from Developer settings by hand.",
  };
}

export const githubManifest: ConnectorManifest = {
  id: asConnectorId("github"),
  displayName: "GitHub",
  capabilities: [GIT_TRANSPORT],
  linkedWrites: [],
  extensions: {
    [GIT_TRANSPORT]: gitTransportExtensionDeclarations,
  },
  credentialKinds: ["api_token"],
  credentialLabels: {
    apiToken: "Personal access token",
  },
  configFields: [
    {
      key: "apiBaseUrl",
      label: "API base URL",
      kind: "url",
      placeholder: "https://api.github.com",
      hint: "GitHub Enterprise Server: https://ghe.example.com/api/v3",
    },
    {
      key: "webBaseUrl",
      label: "Git base URL",
      kind: "url",
      placeholder: "https://github.com",
      hint: "Where clone URLs live. Enterprise Server: https://ghe.example.com",
    },
  ],
  catalog: {
    description:
      "Repositories over the Git wire protocol: discovery through the REST API, refs and fetch through git-upload-pack. Connected repositories become projects.",
    vendorUrl: "https://github.com",
    docsUrl:
      "https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens",
    icon: "github",
  },
  credentialSetup: {
    instructions: [
      "A read-only token is enough — Trusplex reads repositories and never pushes.",
      "Grant access only to the repositories you want to become projects.",
      "The token is verified against GitHub before anything is stored.",
    ],
    createCredentialUrl,
  },
};
