/**
 * The identity_provider implementation, shared by every preset.
 *
 * The connector owns the protocol; the engine owns pending-login state,
 * user records, and sessions. Nothing here knows what a Trusplex user is,
 * and nothing in the engine knows what Entra calls a tenant.
 */

import {
  type CapabilityDeclaration,
  type InstanceContext,
  type Resource,
  ValidationError,
  asConnectorId,
  makeUrn,
} from "@trusplex/kernel";
import {
  IDENTITY_PROVIDER,
  IDENTITY_PROVIDER_FEATURES,
  IDENTITY_PROVIDER_RESOURCE,
  type AuthorizationRequest,
  type ExchangeRequest,
  type IdentityClaims,
  type IdentityProviderCapability,
  type IdentityProviderCore,
  authorizationRequestSchema,
  exchangeRequestSchema,
} from "@trusplex/capability-identity-provider";
import { Discovery } from "../core/discovery.js";
import {
  authorizationUrl,
  clientCredentialsOf,
  exchangeCode,
} from "../core/flow.js";
import {
  buttonLabelOf,
  logoUrlOf,
  scopesOf,
  type IdentityProviderPreset,
} from "../core/presets.js";

export class OidcIdentityProvider implements IdentityProviderCapability {
  private readonly ctx: InstanceContext;
  private readonly preset: IdentityProviderPreset;
  private readonly discovery: Discovery;

  constructor(ctx: InstanceContext, preset: IdentityProviderPreset) {
    this.ctx = ctx;
    this.preset = preset;
    this.discovery = new Discovery(ctx.fetch);
  }

  /** The issuer this account resolves to — pure, config-derived. */
  issuer(): string {
    return this.preset.issuerFrom(this.ctx.config);
  }

  async declaration(): Promise<CapabilityDeclaration> {
    const supports: string[] = [
      IDENTITY_PROVIDER_FEATURES.authorizationCode,
      IDENTITY_PROVIDER_FEATURES.pkce,
    ];
    if (this.ctx.credentials.kind === "key_pair" && this.ctx.credentials.secret !== "") {
      supports.push(IDENTITY_PROVIDER_FEATURES.confidentialClient);
    }
    try {
      const document = await this.discovery.document(this.issuer());
      supports.push(IDENTITY_PROVIDER_FEATURES.discovery);
      if (document.userinfo_endpoint) {
        supports.push(IDENTITY_PROVIDER_FEATURES.userinfo);
      }
      if (document.end_session_endpoint) {
        supports.push(IDENTITY_PROVIDER_FEATURES.endSession);
      }
    } catch {
      // Discovery being down does not un-declare the flow this provider
      // supports; it is reported as a note so the UI can say why sign-in
      // may fail right now.
      return {
        capability: IDENTITY_PROVIDER,
        supports,
        limits: {},
        notes: [`Discovery is not answering at ${this.issuer()} right now.`],
      };
    }
    return { capability: IDENTITY_PROVIDER, supports, limits: {} };
  }

  async describe(): Promise<Resource<IdentityProviderCore>> {
    const issuer = this.issuer();
    const document = await this.discovery.document(issuer);
    const core: IdentityProviderCore = {
      issuer: issuer.replace(/\/$/, ""),
      displayName: buttonLabelOf(this.ctx.config) ?? this.preset.displayName,
      authorizationEndpoint: document.authorization_endpoint,
      tokenEndpoint: document.token_endpoint,
      jwksUri: document.jwks_uri,
      userinfoEndpoint: document.userinfo_endpoint ?? null,
      endSessionEndpoint: document.end_session_endpoint ?? null,
      scopes: scopesOf(this.preset, this.ctx.config),
      logoUrl: logoUrlOf(this.ctx.config),
    };
    return {
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: IDENTITY_PROVIDER,
        resourceType: IDENTITY_PROVIDER_RESOURCE.provider,
        providerResourceId: core.issuer,
      }),
      core,
      ext: {},
      raw: document,
      meta: {
        accountId: this.ctx.accountId,
        connectorId: asConnectorId(this.preset.id),
        fetchedAt: new Date(this.ctx.clock.now()).toISOString(),
      },
    };
  }

  async authorizationUrl(request: AuthorizationRequest): Promise<string> {
    const parsed = authorizationRequestSchema.parse(request);
    if (!isSafeRedirect(parsed.redirectUri)) {
      throw new ValidationError(
        `Redirect URI ${parsed.redirectUri} must be an absolute http(s) URL.`,
      );
    }
    const document = await this.discovery.document(this.issuer());
    return authorizationUrl({
      discovery: document,
      client: clientCredentialsOf(this.ctx.credentials),
      scopes: scopesOf(this.preset, this.ctx.config),
      redirectUri: parsed.redirectUri,
      state: parsed.state,
      nonce: parsed.nonce,
      codeChallenge: parsed.codeChallenge,
      loginHint: parsed.loginHint,
      prompt: parsed.prompt,
    });
  }

  async exchange(request: ExchangeRequest): Promise<IdentityClaims> {
    const parsed = exchangeRequestSchema.parse(request);
    const document = await this.discovery.document(this.issuer());
    return exchangeCode({
      fetchImpl: this.ctx.fetch,
      discovery: document,
      client: clientCredentialsOf(this.ctx.credentials),
      code: parsed.code,
      redirectUri: parsed.redirectUri,
      codeVerifier: parsed.codeVerifier,
      nonce: parsed.nonce,
      signal: this.ctx.signal,
    });
  }
}

function isSafeRedirect(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}
