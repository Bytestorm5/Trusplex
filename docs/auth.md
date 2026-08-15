# Auth: identity, sessions, SSO, and permissions

Two cleanly separated halves, both engine-owned so web, worker, and MCP behave identically:

- **Identity** (who you are): `packages/engine/src/auth/users.ts` + `sessions.ts` + `federated.ts`
- **Authorization** (what you may do): [Alfiz](https://www.alfiz.dev), wired in `alfiz.ts` + `alfiz-driver.ts`

## Local login

First boot seeds **`admin` / `admin`** with a forced password change — the login page says so, the dashboard is unreachable until it happens, and the users table badges any account still on a default password. Passwords are scrypt-hashed; sessions are opaque ids + HMAC (key HKDF-derived from the engine master key), stored server-side, 12h TTL.

## Arbitrary SSO (OIDC) — providers are Connections

An identity provider needs a client id and secret, so it is a Connection (ADR-0009's key rule, applied in ADR-0010). Providers are added at **Settings → Connections**, filtered to `identity_provider`; **Settings → Access** keeps a read-only panel with a shortcut into the catalog. Presets ship for Google, Microsoft Entra ID, Okta, Auth0, Keycloak and Authentik, plus **Custom OIDC** for anything with a discovery document.

- The connector owns the protocol; the engine owns pending logins, users, and sessions.
- Discovery is probed at add time (fail fast on typos), and the document's `issuer` must match the configured one.
- The flow is authorization-code + PKCE (S256) with nonce; id_tokens are verified against the provider's JWKS via `jose` with issuer + audience checks, and the nonce is checked *after* the signature.
- Redirect URI per provider: `<origin>/api/auth/oidc/<connection-id>/callback` — shown on the connection's own page.
- Each provider takes a **logo image URL**, rendered on the sign-in button.
- First-time federated users are auto-provisioned as **Viewers** and promoted by an admin; deactivating a user here locks them out regardless of their IdP.
- Client secrets are envelope-encrypted with the same per-account data-key scheme as every other connection credential, and rotation keeps the §8.4 fingerprint-swap gate (the fingerprint is the issuer).
- Deployments that predate ADR-0010 migrate their legacy provider rows into Connections on boot, users included.

## Permissions (Alfiz)

The catalog (namespace `trusplex`) is code, next to what it gates:

| Permission | Notes |
|---|---|
| `trusplex.accounts.read` / `accounts.manage` | connections |
| `trusplex.bindings.manage` | project ↔ account bindings |
| `trusplex.dns.read` / `dns.write` / `dns.delete` | delete is destructive |
| `trusplex.domains.search` / `domains.register` | register is destructive |
| `trusplex.projects.read` / `projects.manage` | repository-backed projects; manage is destructive |
| `trusplex.audit.read` | |
| `trusplex.users.manage` / `auth.manage` | users, roles, SSO config |

Scopes: `trusplex.org:root` → `trusplex.project:<id>`; project checks walk up to org grants via the ancestry resolver.

Seeded roles (by stable id): **Admin** (`trusplex.*` + `alfiz_internal.*`), **Operator** (dns + domains + projects + read accounts/audit), **Viewer** (reads + search). Their patterns are reconciled on every boot, so a new capability reaches existing deployments without three hand edits. The worker and MCP run as service principals holding Operator.

The feature services (dns, search) call `authorizer.require(auth, permission, scope)` inside the engine before acting and append audit events after — web, worker, and MCP cannot reach those writes ungated. Project import/removal authorizes inside the engine (`eng.git`), like dns and search. Account, binding, and user management is gated at the app boundary in this slice: every server action touching them starts with `eng.auth.require(...)`. The dashboard also narrows navigation with `heldKeys` — conditional UI, never the gate.

## Production notes

Set `TRUSPLEX_MASTER_KEY` (64 hex chars = 32 bytes), `TRUSPLEX_DATA_DIR`, and — for multi-node deployments — `TRUSPLEX_DATABASE_URL=postgres://…` so users, sessions, grants, and revokes live in a shared transactional store (ADR-0007; the default is local SQLite). Without a key the engine generates one into `<dataDir>/master.key` (0600) — fine for development, not for production key management. Rotating the master key is not yet automated (re-wrap of data keys is a follow-up).
