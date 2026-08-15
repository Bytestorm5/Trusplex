/**
 * A manifest per preset. Everything the Connections UI renders for an
 * identity provider — card, config form, credential wording, setup
 * instructions — comes from here, so adding a vendor is a table entry
 * rather than a UI change.
 */

import {
  type ConnectorManifest,
  type CredentialSetupLink,
  asConnectorId,
} from "@trusplex/kernel";
import { IDENTITY_PROVIDER } from "@trusplex/capability-identity-provider";
import type { IdentityProviderPreset } from "./core/presets.js";

export function manifestFor(
  preset: IdentityProviderPreset,
): ConnectorManifest {
  const createCredentialUrl = preset.consoleUrl
    ? (): CredentialSetupLink => ({
        url: preset.consoleUrl!,
        // Nobody's OAuth console takes a pre-scoped deep link: the client
        // is created by hand and the redirect URI pasted back. Saying
        // `prefilled: true` here would be the UI promising what the
        // manifest cannot build.
        prefilled: false,
        note: "Create a web application client, then paste its id and secret here.",
      })
    : undefined;

  return {
    id: asConnectorId(preset.id),
    displayName: preset.displayName,
    capabilities: [IDENTITY_PROVIDER],
    linkedWrites: [],
    extensions: { [IDENTITY_PROVIDER]: [] },
    credentialKinds: ["key_pair"],
    credentialLabels: {
      keyId: "Client ID",
      secret: "Client secret",
    },
    configFields: preset.configFields,
    catalog: {
      description: preset.description,
      ...(preset.vendorUrl ? { vendorUrl: preset.vendorUrl } : {}),
      ...(preset.docsUrl ? { docsUrl: preset.docsUrl } : {}),
      icon: preset.icon,
    },
    credentialSetup: {
      instructions:
        preset.instructions.length > 0
          ? preset.instructions
          : [
              "Register Trusplex as an OAuth client at the provider.",
              "Authorization code flow with PKCE; paste the client id and secret here.",
              "Leave the secret empty for a public client.",
            ],
      ...(createCredentialUrl ? { createCredentialUrl } : {}),
    },
  };
}
