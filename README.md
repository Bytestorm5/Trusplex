# trusplex

**One contract over every provider. One dashboard for the operator. One surface the agent can actually see.**

Trusplex is a provider-agnostic control plane for web operations. Every provider in your stack sits behind one typed contract; the same normalized state drives the dashboard, the worker, and an agent surface that can read your whole project and write to it safely.

This repository is the **precedent-setting first slice**: the monorepo structure, layering rules, and enforcement that every later capability and connector will follow — plus two working features chosen to be deliberately different kinds of problem:

- **Domain search** — mostly in-house: candidate generation, direct ICANN RDAP lookups, DNS-presence probing, trademark screening, merged with availability answers from every connected registrar that can give one. Registration goes through the one connection the user names.
- **DNS** — practically a passthrough: display the records for a domain, route automatically to the connection that holds the zone, pass edits through — then track propagation until public resolvers agree, and expose the same edit path programmatically (`engine.dns.requestEdit`) for the rest of the codebase.
- **Monitoring** — per project, every service it depends on with the vendor's own reported status (capability-specific where the connector reports one, service-wide otherwise, honest `unknown` when it reports nothing), plus manually watched services — any public status page or Downdetector company page, no key required — with operator notes for quick failure diagnosis.

The only vendor connector in this slice is **Cloudflare**. The structure is the point; more connectors come with time.

## Quickstart

```sh
pnpm install
pnpm build

# dashboard (Next.js) — http://localhost:3000. This is the only required process.
pnpm --filter @trusplex/web dev

# OPTIONAL — local cron-equivalent for background work (propagation checks).
# Skip it and hit the heartbeat instead; nothing depends on this process.
pnpm --filter @trusplex/worker dev

# OPTIONAL — agent surface (MCP over stdio) for Claude/agent integrations
pnpm --filter @trusplex/mcp dev
```

**Background work** runs wherever the dashboard runs (ADR-0008): `GET /api/heartbeat` is one idempotent tick of all pending work. Hosted, point any cron at it — Vercel cron, a GitHub Actions schedule, an uptime pinger — every minute is plenty, and set `TRUSPLEX_HEARTBEAT_TOKEN` so only your scheduler can call it (`Authorization: Bearer <token>`, or `?token=` if the cron can't set headers). Locally, either run the worker above or just `curl localhost:3000/api/heartbeat` when curious.

Sign in with **`admin` / `admin`**. You will be forced to change it immediately — the default credential is not a credential.

State lives in a **local SQLite database** by default (`./data/trusplex.db`, plus envelope-encrypted credentials and the master key file; see ADR-0007). For a **remote database**, set `TRUSPLEX_DATABASE_URL=postgres://…` — writes are fully transactional across nodes. Existing JSON-store data (the original ADR-0004 layout) is imported automatically on first boot. Set `TRUSPLEX_DATA_DIR` and `TRUSPLEX_MASTER_KEY` (64 hex chars) in production; without them a data dir and key file are created on first boot.

Add a Cloudflare or GitHub connection under **Settings → Connections** with a scoped token (verified before anything is stored) — identity providers live there too, since a client id and secret is a credential. Import repositories into projects under **Projects**. Add users and roles under **Settings → Access**.

## Repository map

```
apps/
  web/        Next.js dashboard — thin: server actions call the engine, nothing else
  worker/     plain Node — propagation checks + monitoring samples, future reconciliation & uptime
  mcp/        agent surface — engine capabilities as MCP tools over stdio
packages/
  kernel/     zero-dependency contracts: envelope, errors, URNs, connector factory shapes
  capabilities/
    dns/                  Core schemas, verbs, declaration features, conformance suite
    domain-registration/  same, for registrars
    domain-search/        same, for search signals (implemented in-house)
    service-status/       same, for the observed health of named third-party services
    git-transport/        same, for repositories + the Git wire protocol parser
    identity-provider/    same, for OIDC discovery, PKCE, and verified claims
  connectors/
    cloudflare/           dns (full write path) + domain_registration (honest about its gaps)
    github/               git_transport — REST discovery, refs over git-upload-pack
    git-remote/           git_transport for any bare remote; the Custom option
    oidc/                 identity_provider — Google, Entra, Okta, Auth0, Keycloak, Authentik, Custom
  services/
    domain-search/        the in-house T4 implementation — structurally a connector
    status-watch/         keyless service_status source: public status pages + Downdetector
  registry/   capability ↔ connector resolution; the §8.6 account-resolution rules
  engine/     state, credentials, accounts, bindings, projects, audit, auth (password+OIDC+Alfiz), jobs
  ui/         the Trusplex design system as typed React components + one stylesheet
tooling/      shared tsconfig / eslint / vitest presets
docs/         architecture spec, ADRs, feature docs
.claude/skills/trusplex-design/   the design system as an agent skill
```

## The rules that matter

1. **Layers point down**: `apps → engine → registry → connectors|services → capabilities → kernel`. A connector imports the kernel and the capabilities it implements — nothing else in the workspace. Mechanically enforced by `dependency-cruiser` (`pnpm depcruise`) and ESLint; CI blocks violations.
2. **A connector is code; a Provider Account is data.** One operator with three Cloudflare accounts is the normal case. Everything — URNs, rate limits, declarations, audit — is account-scoped.
3. **Ambiguity is an error.** A natural-key operation that resolves in more than one bound account raises `AmbiguousTargetError` listing every candidate. Nothing ever guesses, least of all the agent surface.
4. **Conformance ships from the capability.** A connector either passes the capability's suite or it does not, and CI says which.
5. **`raw` is always present.** Core is portable, `ext.*` is declared, and the untouched provider response never gets stripped.

Read [`docs/architecture.md`](docs/architecture.md) for the full specification, [`docs/adr/`](docs/adr) for the decisions taken in this slice, and [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening a PR.

## Verification

```sh
pnpm verify   # build + typecheck + tests + lint + dependency-cruiser
```

## Auth & permissions

Login is username/password (seeded `admin`/`admin`, forced change) plus any number of OIDC provider *connections* (Okta, Entra, Google, Auth0, Keycloak, Authentik — or Custom, for anything with a discovery document). Authorization is [Alfiz](https://www.alfiz.dev): the permission catalog lives in code (`packages/engine/src/auth/alfiz.ts`), users hold role grants (`Admin`, `Operator`, `Viewer`), and every engine entry point — web, worker, MCP alike — checks the same gate. See [`docs/auth.md`](docs/auth.md).
