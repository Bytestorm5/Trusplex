/**
 * One protocol, several vendors, and a Custom option that is bound to
 * none of them.
 *
 * Presets differ only in how the issuer is derived from configuration and
 * in what the vendor calls its console — so they live in a table rather
 * than in seven near-identical packages. Extraction (spec §11) moves this
 * package as a unit: there is no per-vendor logic to split.
 */

import {
  type ConnectorConfigField,
  ValidationError,
} from "@trusplex/kernel";

export interface IdentityProviderPreset {
  /** Connector id — the catalog card and the Provider Account both use it. */
  readonly id: string;
  readonly displayName: string;
  /** Design-system mark id. */
  readonly icon: string;
  readonly description: string;
  readonly vendorUrl?: string;
  readonly docsUrl?: string;
  /** Where the operator creates the OAuth client. */
  readonly consoleUrl?: string;
  readonly defaultScopes: string;
  /** Vendor-specific settings, on top of the shared ones. */
  readonly configFields: readonly ConnectorConfigField[];
  readonly instructions: readonly string[];
  /** Derive the issuer from per-account config. Pure. */
  issuerFrom(config: Readonly<Record<string, unknown>> | undefined): string;
}

const read = (
  config: Readonly<Record<string, unknown>> | undefined,
  key: string,
): string | null => {
  const value = config?.[key];
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
};

const require_ = (
  config: Readonly<Record<string, unknown>> | undefined,
  key: string,
  label: string,
): string => {
  const value = read(config, key);
  if (!value) {
    throw new ValidationError(`${label} is required for this provider.`);
  }
  return value;
};

const trimSlash = (value: string): string => value.replace(/\/+$/, "");

/** `acme.okta.com` and `https://acme.okta.com` should both work. */
const asHttps = (value: string): string =>
  trimSlash(/^https?:\/\//i.test(value) ? value : `https://${value}`);

const SHARED_FIELDS: readonly ConnectorConfigField[] = [
  {
    key: "scopes",
    label: "Scopes",
    kind: "mono",
    hint: "Space separated. `openid` is required by the protocol.",
    placeholder: "openid email profile",
  },
  {
    key: "logoUrl",
    label: "Logo image URL",
    kind: "url",
    hint: "Shown on the sign-in button. Leave empty to use the built-in mark.",
  },
  {
    key: "buttonLabel",
    label: "Sign-in button label",
    kind: "text",
    hint: 'Defaults to the connection name — "Continue with <name>".',
  },
];

export const PRESETS: readonly IdentityProviderPreset[] = [
  {
    id: "oidc",
    displayName: "Custom OIDC provider",
    icon: "oidc",
    description:
      "Any OIDC-compliant issuer, named by URL. Discovery is probed before the connection is stored.",
    docsUrl: "https://openid.net/specs/openid-connect-discovery-1_0.html",
    defaultScopes: "openid email profile",
    configFields: [
      {
        key: "issuer",
        label: "Issuer URL",
        kind: "url",
        required: true,
        placeholder: "https://idp.example.com",
        hint: "Discovery reads <issuer>/.well-known/openid-configuration.",
      },
      ...SHARED_FIELDS,
    ],
    instructions: [
      "Register Trusplex as a confidential client at your provider.",
      "Authorization code flow with PKCE; the redirect URI is shown after saving.",
      "Public clients work too — leave the client secret empty.",
    ],
    issuerFrom: (config) => asHttps(require_(config, "issuer", "Issuer URL")),
  },
  {
    id: "google",
    displayName: "Google",
    icon: "google",
    description: "Google Workspace and consumer Google accounts.",
    vendorUrl: "https://accounts.google.com",
    consoleUrl: "https://console.cloud.google.com/apis/credentials/oauthclient",
    docsUrl: "https://developers.google.com/identity/openid-connect/openid-connect",
    defaultScopes: "openid email profile",
    configFields: SHARED_FIELDS,
    instructions: [
      "Create an OAuth 2.0 Client ID of type Web application.",
      "Add the redirect URI shown below to Authorized redirect URIs.",
      "Restrict sign-in to your Workspace domain at Google, not here.",
    ],
    issuerFrom: () => "https://accounts.google.com",
  },
  {
    id: "microsoft-entra",
    displayName: "Microsoft Entra ID",
    icon: "microsoft",
    description:
      "Entra ID (formerly Azure AD). Single tenant, multi-tenant, or personal accounts.",
    vendorUrl: "https://entra.microsoft.com",
    consoleUrl: "https://entra.microsoft.com",
    docsUrl:
      "https://learn.microsoft.com/entra/identity-platform/v2-protocols-oidc",
    defaultScopes: "openid email profile",
    configFields: [
      {
        key: "tenant",
        label: "Tenant",
        kind: "mono",
        required: true,
        defaultValue: "organizations",
        placeholder: "contoso.onmicrosoft.com",
        hint: "A tenant id, a domain, or `organizations` / `consumers` / `common`.",
      },
      ...SHARED_FIELDS,
    ],
    instructions: [
      "Register an application in Entra ID and add a Web redirect URI.",
      "Create a client secret under Certificates & secrets.",
      "Single tenant? Use the tenant id or domain rather than `organizations`.",
    ],
    issuerFrom: (config) =>
      `https://login.microsoftonline.com/${require_(config, "tenant", "Tenant")}/v2.0`,
  },
  {
    id: "okta",
    displayName: "Okta",
    icon: "okta",
    description: "Okta org and custom authorization servers.",
    vendorUrl: "https://www.okta.com",
    docsUrl: "https://developer.okta.com/docs/concepts/auth-servers/",
    defaultScopes: "openid email profile",
    configFields: [
      {
        key: "domain",
        label: "Okta domain",
        kind: "mono",
        required: true,
        placeholder: "acme.okta.com",
      },
      {
        key: "authorizationServerId",
        label: "Authorization server id",
        kind: "mono",
        hint: "Leave empty for the org server. `default` for the default custom server.",
      },
      ...SHARED_FIELDS,
    ],
    instructions: [
      "Create an OIDC Web application in the Okta admin console.",
      "Assign the users or groups who should be able to sign in.",
    ],
    issuerFrom: (config) => {
      const domain = asHttps(require_(config, "domain", "Okta domain"));
      const server = read(config, "authorizationServerId");
      return server ? `${domain}/oauth2/${server}` : domain;
    },
  },
  {
    id: "auth0",
    displayName: "Auth0",
    icon: "auth0",
    description: "Auth0 tenants, including custom domains.",
    vendorUrl: "https://auth0.com",
    docsUrl: "https://auth0.com/docs/authenticate/protocols/openid-connect-protocol",
    defaultScopes: "openid email profile",
    configFields: [
      {
        key: "domain",
        label: "Auth0 domain",
        kind: "mono",
        required: true,
        placeholder: "acme.eu.auth0.com",
      },
      ...SHARED_FIELDS,
    ],
    instructions: [
      "Create a Regular Web Application in the Auth0 dashboard.",
      "Add the redirect URI shown below to Allowed Callback URLs.",
    ],
    issuerFrom: (config) =>
      `${asHttps(require_(config, "domain", "Auth0 domain"))}/`,
  },
  {
    id: "keycloak",
    displayName: "Keycloak",
    icon: "keycloak",
    description: "Self-hosted Keycloak, per realm.",
    vendorUrl: "https://www.keycloak.org",
    docsUrl: "https://www.keycloak.org/securing-apps/oidc-layers",
    defaultScopes: "openid email profile",
    configFields: [
      {
        key: "baseUrl",
        label: "Keycloak base URL",
        kind: "url",
        required: true,
        placeholder: "https://sso.example.com",
      },
      {
        key: "realm",
        label: "Realm",
        kind: "mono",
        required: true,
        defaultValue: "master",
      },
      ...SHARED_FIELDS,
    ],
    instructions: [
      "Create an OpenID Connect client in the realm, access type confidential.",
      "Add the redirect URI shown below to Valid redirect URIs.",
    ],
    issuerFrom: (config) =>
      `${asHttps(require_(config, "baseUrl", "Keycloak base URL"))}/realms/${require_(config, "realm", "Realm")}`,
  },
  {
    id: "authentik",
    displayName: "Authentik",
    icon: "authentik",
    description: "Self-hosted Authentik, per application slug.",
    vendorUrl: "https://goauthentik.io",
    docsUrl: "https://docs.goauthentik.io/docs/providers/oauth2/",
    defaultScopes: "openid email profile",
    configFields: [
      {
        key: "baseUrl",
        label: "Authentik base URL",
        kind: "url",
        required: true,
        placeholder: "https://auth.example.com",
      },
      {
        key: "applicationSlug",
        label: "Application slug",
        kind: "mono",
        required: true,
        placeholder: "trusplex",
      },
      ...SHARED_FIELDS,
    ],
    instructions: [
      "Create an OAuth2/OpenID provider and an application bound to it.",
      "The application slug is the last segment of its issuer URL.",
    ],
    issuerFrom: (config) =>
      `${asHttps(require_(config, "baseUrl", "Authentik base URL"))}/application/o/${require_(config, "applicationSlug", "Application slug")}/`,
  },
];

export const presetById = (id: string): IdentityProviderPreset => {
  const preset = PRESETS.find((candidate) => candidate.id === id);
  if (!preset) throw new ValidationError(`No identity provider preset ${id}`);
  return preset;
};

export const scopesOf = (
  preset: IdentityProviderPreset,
  config: Readonly<Record<string, unknown>> | undefined,
): string[] => {
  const configured = read(config, "scopes") ?? preset.defaultScopes;
  const scopes = configured.split(/\s+/).filter(Boolean);
  // `openid` is what makes this OIDC rather than bare OAuth; a provider
  // asked without it returns no id_token and the login silently degrades.
  return scopes.includes("openid") ? scopes : ["openid", ...scopes];
};

export const logoUrlOf = (
  config: Readonly<Record<string, unknown>> | undefined,
): string | null => read(config, "logoUrl");

export const buttonLabelOf = (
  config: Readonly<Record<string, unknown>> | undefined,
): string | null => read(config, "buttonLabel");
