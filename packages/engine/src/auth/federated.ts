/**
 * Federated sign-in over identity_provider Connections.
 *
 * An identity provider needs a client id and a client secret, and the key
 * rule (ADR-0009) is not negotiable about what that makes it: a Connection.
 * So there is no bespoke OIDC provider table any more — providers are
 * Provider Accounts of the OIDC connectors, with the same vault, the same
 * rotation, the same fingerprint-swap gate, and the same Connections UI as
 * Cloudflare or GitHub.
 *
 * What stays here is what is ours rather than the provider's: the pending
 * login (state, nonce, PKCE verifier), the user record, and the session.
 * The protocol itself lives in the connector.
 */

import { createHash, randomBytes } from "node:crypto";
import {
  type AccountId,
  AuthError,
  NotFoundError,
  ValidationError,
  asAccountId,
} from "@trusplex/kernel";
import {
  IDENTITY_PROVIDER,
  type IdentityProviderCapability,
} from "@trusplex/capability-identity-provider";
import type { StateStore } from "../store/state-store.js";
import type { AccountService, ProviderAccountRow } from "../accounts.js";
import type { AccountRuntimeInfo, InstancePool } from "../instances.js";

const PENDING = "oidc_pending";
const PENDING_TTL_MS = 10 * 60 * 1000;

/** What the login page renders. No secrets, and no network call. */
export interface FederatedProviderPublic {
  /** The Provider Account id — what the callback URL is keyed by. */
  id: string;
  /** Button label: "Continue with <name>". */
  name: string;
  connectorId: string;
  /** Operator-supplied image URL; null falls back to the connector's mark. */
  logoUrl: string | null;
  /**
   * The issuer, when it is already known from the connection's fingerprint.
   * Rendered as provenance, never used to make a decision.
   */
  issuer: string | null;
}

interface PendingAuthRow {
  state: string;
  accountId: string;
  nonce: string;
  codeVerifier: string;
  redirectUri: string;
  expiresAt: string;
}

export interface FederatedClaims {
  accountId: string;
  subject: string;
  email: string | null;
  name: string | null;
}

export class FederatedLoginService {
  private readonly store: StateStore;
  private readonly accounts: AccountService;
  private readonly pool: InstancePool;

  constructor(options: {
    store: StateStore;
    accounts: AccountService;
    pool: InstancePool;
  }) {
    this.store = options.store;
    this.accounts = options.accounts;
    this.pool = options.pool;
  }

  /** Every Connection serving identity_provider, whatever its status. */
  providers(): ProviderAccountRow[] {
    return this.accounts
      .list()
      .filter((account) =>
        account.enabledCapabilities.includes(IDENTITY_PROVIDER),
      );
  }

  /** Sign-in buttons: active providers only, resolved without a round trip. */
  listPublic(): FederatedProviderPublic[] {
    return this.providers()
      .filter((account) => account.status === "active")
      .map((account) => ({
        id: account.id,
        name: readString(account.config["buttonLabel"]) ?? account.label,
        connectorId: account.connectorId as string,
        logoUrl: readString(account.config["logoUrl"]),
        // identify() returns the issuer for these connectors, so the
        // fingerprint IS the issuer — no discovery needed to render a page.
        issuer: account.fingerprint,
      }));
  }

  /** Step 1: mint the pending login and build the authorization redirect. */
  async beginLogin(
    accountId: string,
    redirectUri: string,
  ): Promise<{ authorizationUrl: string; state: string }> {
    const account = this.providerAccount(accountId);
    if (account.status !== "active") {
      throw new AuthError(`${account.label} is ${account.status}.`);
    }

    const state = randomBytes(24).toString("base64url");
    const nonce = randomBytes(24).toString("base64url");
    const codeVerifier = randomBytes(48).toString("base64url");
    const codeChallenge = createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");

    const authorizationUrl = await this.idpOf(account).authorizationUrl({
      redirectUri,
      state,
      nonce,
      codeChallenge,
    });

    await this.store.update<PendingAuthRow>(PENDING, (rows) => ({
      rows: [
        ...rows.filter((row) => new Date(row.expiresAt) > new Date()),
        {
          state,
          accountId: account.id,
          nonce,
          codeVerifier,
          redirectUri,
          expiresAt: new Date(Date.now() + PENDING_TTL_MS).toISOString(),
        },
      ],
    }));

    return { authorizationUrl, state };
  }

  /** Step 2: burn the pending login and exchange the code for claims. */
  async completeLogin(state: string, code: string): Promise<FederatedClaims> {
    if (state === "" || code === "") {
      throw new AuthError("The provider returned no state or code.");
    }
    // Burn first: a replayed callback must not get a second exchange even
    // if the first one is still in flight.
    const pending = await this.store.update<
      PendingAuthRow,
      PendingAuthRow | undefined
    >(PENDING, (rows) => {
      const found = rows.find((row) => row.state === state);
      return {
        rows: rows.filter(
          (row) =>
            row.state !== state && new Date(row.expiresAt) > new Date(),
        ),
        result: found,
      };
    });
    if (!pending || new Date(pending.expiresAt) <= new Date()) {
      throw new AuthError("Login attempt expired or unknown — start again.");
    }

    const account = this.providerAccount(pending.accountId);
    const claims = await this.idpOf(account).exchange({
      code,
      redirectUri: pending.redirectUri,
      codeVerifier: pending.codeVerifier,
      nonce: pending.nonce,
    });

    return {
      accountId: account.id,
      subject: claims.subject,
      email: claims.email,
      name: claims.name,
    };
  }

  /** Discovery-backed detail for the Connections UI. Hits the network. */
  async describe(accountId: string) {
    const account = this.providerAccount(accountId);
    return this.idpOf(account).describe();
  }

  private providerAccount(accountId: string): ProviderAccountRow {
    let account: ProviderAccountRow;
    try {
      account = this.accounts.get(asAccountId(accountId));
    } catch {
      throw new NotFoundError(`No identity provider connection ${accountId}`);
    }
    if (!account.enabledCapabilities.includes(IDENTITY_PROVIDER)) {
      throw new ValidationError(
        `${account.label} is not serving identity_provider.`,
      );
    }
    return account;
  }

  private idpOf(account: ProviderAccountRow): IdentityProviderCapability {
    const info: AccountRuntimeInfo = {
      accountId: account.id as AccountId,
      connectorId: account.connectorId,
      credentials: this.accounts.credentialsOf(account),
      config: account.config,
      fingerprint: account.fingerprint,
    };
    return this.pool.capabilityFor<IdentityProviderCapability>(
      info,
      IDENTITY_PROVIDER,
    );
  }
}

const readString = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
