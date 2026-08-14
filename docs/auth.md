# Auth: identity, sessions, SSO, and permissions

Two cleanly separated halves, both engine-owned so web, worker, and MCP behave identically:

- **Identity** (who you are): `packages/engine/src/auth/users.ts` + `sessions.ts` + `oidc.ts`
- **Authorization** (what you may do): [Alfiz](https://www.alfiz.dev), wired in `alfiz.ts` + `alfiz-driver.ts`

## Local login

First boot seeds **`admin` / `admin`** with a forced password change — the login page says so, the dashboard is unreachable until it happens, and the users table badges any account still on a default password. Passwords are scrypt-hashed; sessions are opaque ids + HMAC (key HKDF-derived from the engine master key), stored server-side, 12h TTL.

## Arbitrary SSO (OIDC)

Admins add providers at **Settings → Access**: name, issuer URL, client id, client secret (optional for public clients), scopes. Anything with a standard discovery document works — Okta, Entra ID, Google, Keycloak, Authentik, Dex…

- Discovery is probed at add time (fail fast on typos).
- The flow is authorization-code + PKCE (S256) with nonce; id_tokens are verified against the provider's JWKS via `jose` with issuer + audience checks.
- Redirect URI per provider: `<origin>/api/auth/oidc/<provider-id>/callback`.
- First-time federated users are auto-provisioned as **Viewers** and promoted by an admin; deactivating a user here locks them out regardless of their IdP.
- Client secrets are envelope-encrypted with the same per-record data-key scheme as connector credentials.

## Permissions (Alfiz)

The catalog (namespace `trusplex`) is code, next to what it gates:

| Permission | Notes |
|---|---|
| `trusplex.accounts.read` / `accounts.manage` | connections |
| `trusplex.bindings.manage` | project ↔ account bindings |
| `trusplex.dns.read` / `dns.write` / `dns.delete` | delete is destructive |
| `trusplex.domains.search` / `domains.register` | register is destructive |
| `trusplex.audit.read` | |
| `trusplex.users.manage` / `auth.manage` | users, roles, SSO config |

Scopes: `trusplex.org:root` → `trusplex.project:<id>`; project checks walk up to org grants via the ancestry resolver.

Seeded roles (by stable id): **Admin** (`trusplex.*` + `alfiz_internal.*`), **Operator** (dns + domains + read accounts/audit), **Viewer** (reads + search). The worker and MCP run as service principals holding Operator.

The feature services (dns, search) call `authorizer.require(auth, permission, scope)` inside the engine before acting and append audit events after — web, worker, and MCP cannot reach those writes ungated. Account, binding, user, and SSO management is gated at the app boundary in this slice: every server action touching them starts with `eng.auth.require(...)`. The dashboard also narrows navigation with `heldKeys` — conditional UI, never the gate.

## Production notes

Set `TRUSPLEX_MASTER_KEY` (64 hex chars = 32 bytes), `TRUSPLEX_DATA_DIR`, and — for multi-node deployments — `TRUSPLEX_DATABASE_URL=postgres://…` so users, sessions, grants, and revokes live in a shared transactional store (ADR-0007; the default is local SQLite). Without a key the engine generates one into `<dataDir>/master.key` (0600) — fine for development, not for production key management. Rotating the master key is not yet automated (re-wrap of data keys is a follow-up).
