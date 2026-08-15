# ADR-0010 — Git connections, repository-backed projects, and identity providers as Connections

**Status:** accepted · **Date:** 2026-08-15

## Git transport is a capability, and Git hosts are Connections

`git_transport` (T1) joins the catalog: enumerate the repositories a credential can reach, and hand back everything needed to fetch one over the Git wire protocol. The contract is deliberately narrow — pull requests, issues, and Actions are *repo hosting* (T2) and would make the capability unimplementable by a bare remote.

Two implementations ship together, for the same reason `dns` shipped with two: a single-connector T1 abstraction is a lie that stays undiscovered for six months.

- **`github`** — discovery through the REST API (the only way to answer "what can this credential reach"), refs and fetch through `git-upload-pack`. Works against github.com and Enterprise Server via declared config.
- **`git-remote`** (**Custom**) — any Git host or bare remote over smart HTTP. Repositories are named by URL because a bare server cannot be asked what it holds; everything else is read off the advertisement, including the default branch (`symref=HEAD`).

The smart-HTTP ref advertisement is parsed by a helper that ships **from the capability package** (`wire.ts`), not from either connector. It is a real standard, both implementations need exactly the same parser, and duplicating it would be the first step toward two subtly different ones.

**The custom option is not a courtesy.** Any category with many named vendors needs one connector bound to none of them, or the catalog quietly asserts that the only Git that exists is the Git we shipped a card for. The same argument applies to identity providers below.

## A connected repository is a project, keyed by its connection

Projects gain a `key` and a `source`. A repository imported through a Git connection becomes its own project, keyed **`<connection key>/<repository full name>`** — `GitHub1/Bytestorm5/Trusplex`.

The connection segment is load-bearing, not decoration. `Bytestorm5/Trusplex` is ambiguous the moment a second Git connection exists: a personal GitHub account, a client organisation, and a self-hosted mirror can all serve that path, and importing the wrong one is the project-level version of writing to the wrong client's zone (spec §8.6). Provider Accounts therefore carry a **`slug`** — short, unique, operator-editable, prefilled as `GitHub1`, `GitHub2` — and resources stay addressed by URN underneath.

Repository discovery deliberately does **not** go through capability binding: bindings attach an account to a project, and this is the code that creates projects. Every operation is addressed by an explicit account or by a URN, so the ambiguity rule has nothing to resolve.

Importing is explicit and idempotent. A personal GitHub account may reach hundreds of repositories; auto-importing all of them would be a hostile reading of "every connected repository is a project". Selecting a repository *is* connecting it.

The sourceless **workspace project** stays: it is what capability bindings hang off before anything is imported, and it is not deletable.

## Identity providers are Connections

An identity provider needs a client id and a client secret. The key rule (ADR-0009) does not make exceptions for the login page, so the bespoke `oidc_providers` table is gone: providers are Provider Accounts of `identity_provider` connectors, with the same vault, the same rotation, the same fingerprint-swap gate, and the same Connections UI as Cloudflare or GitHub.

The split of responsibility is the interesting part:

- **The connector owns the protocol** — discovery, PKCE authorization URLs, token exchange, and id_token verification (signature, issuer, audience, expiry, nonce). Claims that reach the engine are claims the engine may trust.
- **The engine owns what is ours** — the pending login (state, nonce, verifier), the user record, the session, and the role grant.

Neither half can be done well by the other. `identify()` returns the issuer, which makes the fingerprint meaningful in all three of its uses (§8.4): duplicate detection, rate-limit bucketing, and "this connection now points somewhere else".

Presets (Google, Microsoft Entra ID, Okta, Auth0, Keycloak, Authentik, and **Custom OIDC**) live in one package rather than seven near-identical ones: the vendor-specific surface is a table of issuer shapes over a single protocol, and extraction (spec §11) moves the package whole. Each preset is its own connector id, so two Okta tenants are two Provider Accounts, exactly like two Cloudflare accounts.

Every provider takes a **logo image URL** in its configuration; the login page renders it on the sign-in button, falling back to the design system's monogram. **Settings → Access** keeps a read-only SSO panel with a shortcut into the catalog — identity is still an access concern even though its credential is a connection.

Deployments that predate this ADR migrate on boot: each legacy row becomes an `oidc` connection, federated users' `source` is repointed at the new account id, and discovery is **not** probed while doing it — boot must not fail because someone's IdP is having a bad morning.

## Consequences for the manifest and the UI

Three additions, all of which delete app-layer vendor knowledge:

- **`configFields`** — non-secret per-account settings, declared. The setup form used to special-case `connectorId === "cloudflare"` by hand; now Cloudflare declares `cloudflareAccountId`, GitHub declares its Enterprise base URLs, the Custom remote declares its URL list, and the app renders whatever it is told.
- **`credentialLabels`** — what the vendor calls the credential parts. `key_pair` is `clientId`/`clientSecret` at an OIDC provider and a username/password at a bare Git remote.
- **`catalog.icon` / `catalog.iconUrl`** — a mark for the catalog card. No vendor logos are bundled: an approximate trace of someone's brand is worse than a monogram.

`credentialKinds` gains a third reading. `["none"]` alone still means in-house infrastructure (ADR-0009's reverse rule); `none` **alongside** real kinds means the credential is *optional*, which a public Git remote legitimately needs.

The Connections browser is now a scan, not a read: mark, name, capability tags, button. Prose about a service belongs on its setup page, which is where someone is actually deciding. The capability filter is a checkbox dropdown — capabilities are not mutually exclusive, and the old single-select could not say "Git or DNS".

It is also **grouped by capability rather than by service**, so Cloudflare appears under both `dns` and `domain_registration`. The duplication is deliberate: someone opening this page is shopping for a capability, and a flat grid makes them read every card to find out who serves it. Within a section the section's own capability leads and the rest recede to "this connection would also serve"; connecting from a section preselects that capability, visibly, in the picker.

The setup page is two columns: a vertical column of fields on the left, the capability selection and credential guidance on the right. Fields in a row are scanned and mis-filled; fields in a column are read. The capability selection drives the vendor deep link with **no round trip** — every possible link is precomputed on the server (connectors implement a handful of capabilities, so the subset space is tiny), which is what lets ticking a box stop discarding whatever was already typed.
