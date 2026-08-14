# Capability Tier Map

Reference for a provider-agnostic WebDev control plane. The unit of categorization is the **capability**, not the product or the vendor. A provider is a bundle of capability implementations plus a per-account toggle of which ones are active.

## Tier definitions

| Tier | Name | Meaning | Interface strategy |
|---|---|---|---|
| **T1** | Normalize | A real cross-vendor standard exists | Full typed common interface; will hold |
| **T2** | Wrap | Lifecycle verbs normalize, config doesn't | Normalize verbs; config as declared extension |
| **T3** | Passthrough | Genuinely irreducible | Provider-shaped UI, no abstraction pretense |
| **T4** | Capture | Own the implementation, speak a standard outward | Build it; connectors optional and inbound |

**The Capture test:** roll your own when no cross-vendor schema exists **and** the data is fundamentally yours **and** the implementation is small relative to the abstraction cost. Capture is the default position, not the fallback — owning the implementation while emitting a standard is the strongest anti-lock-in stance available.

Spec versions below should be re-verified at implementation time; the standards themselves are stable, the revision numbers move.

---

## Tier 1 — Normalize

Build a genuine common interface. These will hold.

| Capability | Standard | Providers & integrations |
|---|---|---|
| **DNS** | RFC 1035 record types; zone file as interchange format | Cloudflare, Route53, DigitalOcean, Namecheap, Porkbun, Bunny, deSEC, PowerDNS (self-host), Knot (self-host) |
| **Domain acquisition** | EPP (RFC 5730–5734) for register/transfer/renew; RDAP (RFC 7480+) for lookup | Namecheap, Porkbun, Cloudflare Registrar, Route53 Domains, Gandi, INWX |
| **Object storage** | S3 API (de facto universal) | AWS S3, Cloudflare R2, Backblaze B2, DO Spaces, Wasabi, Hetzner Object Storage, MinIO (self-host), Garage (self-host), SeaweedFS (self-host) |
| **TLS certificates** | ACME (RFC 8555) | Let's Encrypt, ZeroSSL, Google Trust Services, Buypass. Clients: lego, certbot, acme.sh, Caddy, step-ca (self-host) |
| **Email sending** | SMTP (RFC 5321) + MIME as the floor; vendor APIs are an optimization, never the interface | Resend, Postmark, SES, Mailgun, SendGrid, Mailjet, Postfix (self-host), Stalwart (self-host) |
| **Email deliverability DNS** | SPF (RFC 7208), DKIM (RFC 6376), DMARC (RFC 7489), MTA-STS, BIMI | Same as DNS — it *is* DNS |
| **Authentication** | OIDC, OAuth 2.0/2.1, SAML 2.0, WebAuthn/FIDO2, SCIM (provisioning) | Auth0, Clerk, WorkOS, Stytch, Google/GitHub/Apple as IdPs. Self-host: Keycloak, Zitadel, Ory, Authentik, Logto |
| **Database connections** | Postgres wire protocol; MySQL protocol | Neon, Supabase, RDS, DO Managed, PlanetScale, Crunchy, Nile. Self-host: Postgres on any T2 compute |
| **Container deployment** | OCI Image Spec + OCI Distribution Spec | Runtimes: Kubernetes, ECS/Fargate, Cloud Run, Fly.io, Railway, Render, DO App Platform, Nomad, Coolify (self-host), Dokku (self-host). Registries: GHCR, ECR, Docker Hub, Quay, Harbor (self-host) |
| **Git transport** | Git wire protocol | Any Git host or bare remote |

> Container deployment is arguably *more* portable than DNS — the image spec has no equivalent of Cloudflare's `proxied`.

---

## Tier 2 — Wrap

Normalize the lifecycle verbs. Keep provider config as a **declared** extension with a published JSON Schema.

| Capability | Standard (partial or emerging) | Providers & integrations |
|---|---|---|
| **Serverless / source deployment** | Cloud Native Buildpacks (source→image); Vercel Build Output API v3 (documented, framework-agnostic, targeted by OpenNext) | Vercel, Netlify, Cloudflare Pages, AWS Amplify, Render, Railway, Deno Deploy |
| **Edge functions** | WinterTC / WinterCG Minimum Common API (now under an Ecma TC); `fetch(Request) → Response` handler shape | Cloudflare Workers, Deno Deploy, Netlify Edge, Vercel Edge, Fastly Compute, Supabase Edge Functions, AWS Lambda (via generated adapter shim), Node/Bun (self-host) |
| **CI/CD** | No pipeline standard. Artifacts via OCI; results via JUnit XML; scans via SARIF | GitHub Actions, GitLab CI, Buildkite, CircleCI. Self-host: Woodpecker, Forgejo Actions, Drone, Concourse |
| **Compute provisioning** | No true standard; Terraform/OpenTofu as IaC lingua franca; cloud-init for bootstrap | DigitalOcean, Hetzner, AWS EC2, Vultr, Linode, Scaleway, OVH |
| **Database provisioning** | None for control plane (connection layer is T1) | Neon, Supabase, RDS, DO Managed, PlanetScale, Crunchy Bridge, Aiven |
| **Secrets management** | No wire standard. SOPS/age as portable file format. Closest T2 item to T1 in verb shape | Vault, AWS Secrets Manager, Doppler, 1Password, Infisical (self-host), SOPS + age (self-host) |
| **Env var management** | dotenv (de facto) | Same targets as deployment; scope + encrypted-flag normalize cleanly |
| **Repo hosting (API layer)** | None for the API; Git itself is T1 | GitHub, GitLab, Bitbucket, Codeberg. Self-host: Gitea, Forgejo, GitLab CE |
| **Key–value store** | Redis RESP protocol (partial) | Cloudflare KV, Upstash, DynamoDB, Vercel KV. Self-host: Redis, Valkey, Dragonfly |
| **CDN cache** | RFC 9111 (cache semantics), RFC 9213 (`CDN-Cache-Control` targeted directives), purge-by-URL/tag universal | Cloudflare, Fastly, CloudFront, Bunny, Akamai, Varnish (self-host) |
| **WAF / rate limiting (subset)** | None. Minimal common IR: rate-limit-by-IP/path, geo block, ASN block, managed-ruleset on/off | Cloudflare Ruleset Engine, AWS WAF, Fastly, Bunny Shield, Coraza/ModSecurity CRS (self-host) |
| **Edge proxy** | None; intent-level ("hostname X is fronted by CDN") | Cloudflare (realized via DNS `proxied`), Fastly service config, CloudFront distribution |
| **Payments (read models only)** | None. Customer, subscription, invoice, MRR normalize for dashboard purposes | Stripe, Paddle, Lemon Squeezy, Polar |

**Note on Edge Proxy:** this capability exists specifically because `proxied` is not a DNS field — it's a CDN/WAF toggle Cloudflare fused into the DNS record. Modeling it as its own capability with a **linked write** (changing it also modifies a DNS record, surfaced in the UI before apply) is the general pattern for dissolving apparent T3 items.

**Note on Serverless vs Containers:** these are two capabilities a provider may implement independently, not a fork in one. Cloud Run and Fly.io take OCI images *and* offer scale-to-zero semantics.

**Carved out of "edge functions":** bindings are not function concerns. KV → key-value capability (T2), R2 → object storage (T1), D1 → database provisioning (T2). Only Durable Objects resists decomposition.

---

## Tier 3 — Passthrough

The honest residue. Register for discoverability, give each a native-shaped UI, don't abstract.

| Capability | Why it's irreducible | Providers |
|---|---|---|
| **Stateful edge coordination** | Single-threaded coordination + transactional storage with no equivalent anywhere. Genuinely unique, not merely proprietary | Cloudflare Durable Objects |
| **WAF managed ruleset contents** | Vendor-curated rule bodies; nothing to map onto | Cloudflare, AWS, Fastly |
| **Payment write paths** | Checkout, money movement, tax. Merchant-of-record status changes VAT liability — surface as a first-class provider property, not an extension | Stripe (non-MoR); Paddle, Lemon Squeezy, Polar (MoR) |
| **Proprietary inference endpoints** | Model-specific APIs; no meaningful common schema at the capability level | Workers AI, Bedrock, OpenAI, Anthropic, Replicate, Together |

**Deleted rather than demoted:** provider-native analytics. It's captured in T4; a passthrough would be redundant surface.

**On payments:** this is the one category where the no-lock-in principle meets real legal friction. A portability report here is informational at best.

---

## Tier 4 — Capture

Own the implementation. Emit a standard so anyone can swap in or out.

### Observability

| Capability | Standard emitted | Optional connectors |
|---|---|---|
| **Metrics** | OTLP; Prometheus exposition + remote write | Grafana Cloud, Datadog, Prometheus (self-host), VictoriaMetrics |
| **Error tracking** | Sentry envelope protocol (de facto — GlitchTip and Bugsink prove it's swappable) | Sentry, GlitchTip, Bugsink |
| **Log aggregation** | OTLP logs; syslog (RFC 5424); Loki push API | Loki, Grafana Cloud, Datadog, OpenObserve |
| **Uptime monitoring** | HTTP check on an interval — nothing to standardize inbound | Never monitor your host *from* your host: use an external runner region |
| **Alerting & incident response** | PagerDuty Events API v2 as outbound webhook shape | PagerDuty, Opsgenie, Slack, Discord, ntfy, Telegram |
| **Product analytics** | Your events, your schema. No vendor schema to conform to | Optional export: PostHog, Plausible, Umami |
| **Cost monitoring** | **FOCUS** (FinOps Open Cost & Usage Spec) — exported by AWS, Azure, GCP. T1 for those, scrape for everyone else | Watch this one; it is actively moving toward T1 |

### Quality & security

SARIF is the unifying output format across this whole block.

| Capability | Standard emitted | Wrapped tools |
|---|---|---|
| **Vulnerability scanning** | SARIF; SBOM as CycloneDX or SPDX; OSV format | Trivy, OSV-Scanner, Grype, Dependabot alerts |
| **Secret leak detection** | SARIF | gitleaks, trufflehog |
| **Accessibility** | WCAG 2.2; SARIF or W3C EARL | axe-core, Pa11y, Lighthouse |
| **Performance budgets** | `web-vitals` field data into your own analytics pipe; Lighthouse JSON for lab | Lighthouse CI (self-host), CrUX API |
| **CSP & security headers** | CSP Level 3; Reporting API — generate config, host the report endpoint | — |
| **Test results** | JUnit XML in; TAP; CTRF as an emerging option | Any runner; you own history + flake detection |

### Application concerns

No vendor needed at all.

| Capability | Standard emitted | Optional connectors |
|---|---|---|
| **Feature flags** | **OpenFeature** (CNCF) — the cleanest case on the list: trivial to build, real swap-in interface | LaunchDarkly, Flagsmith, Unleash, PostHog |
| **Authorization** | Zanzibar relationship model; OpenFGA/SpiceDB-compatible API. Alternatives: Cedar, OPA/Rego | OpenFGA, SpiceDB, Permit.io |
| **Background jobs & cron** | Standard crontab expressions; Postgres- or Redis-backed | Inngest, Trigger.dev, Temporal, River, Oban |
| **DB migrations** | No standard — wrap a runner rather than writing one | Atlas, Flyway, Sqitch, Prisma Migrate, golang-migrate |
| **Backups** | `pg_dump` / `pg_basebackup` → S3. Portable by construction | WAL-G, pgBackRest, restic, Barman |
| **SEO** | sitemaps.org, robots.txt (RFC 9309), schema.org JSON-LD, OpenGraph — all open specs, zero vendors | — |
| **i18n** | ICU MessageFormat, XLIFF 2.1, Unicode CLDR, BCP 47 | Crowdin, Tolgee, Weblate (self-host) |
| **Dependency upgrades** | Ecosystem manifests are the standard | Renovate (self-host), Dependabot |
| **Email templates** | MJML; MIME multipart | — |
| **Image / asset processing** | Own pipeline or wrap | sharp, imgproxy (self-host), Thumbor |
| **Cookie consent** | Own it by default. Global Privacy Control; IAB TCF 2.2 only if ad-tech demands it | — |
| **Scaffolding & templates** | Your own engine, by definition | — |
| **Environment promotion rules** | Own; env vars are T2, preview-env semantics are provider-shaped | — |

---

## Capabilities that split across tiers

The most common source of schema breakage. Decompose before assigning a tier.

| List item | Decomposition |
|---|---|
| **Email** | Sending **T1** (SMTP) · Deliverability DNS **T1** (it's DNS) · Templates **T4** · Inbound parsing **T3** |
| **Data layer** | Connection **T1** · Provisioning **T2** · Migrations **T4** (wrap a runner) |
| **Backups** | Provider snapshots **T2** · `pg_dump` → S3 **T4** and portable. Prefer T4 — a backup you can't restore to a different vendor isn't a backup |
| **Cost monitoring** | FOCUS exporters **T1** · everyone else **T3** scrape · your aggregation **T4** |
| **Environments** | Env vars **T2** · preview-env semantics **T3** · promotion rules **T4** |
| **Edge functions** | Handler + lifecycle **T2** · KV binding **T2** · R2 binding **T1** · D1 binding **T2** · Durable Objects **T3** |
| **Payments** | Read models **T2** · write paths, tax, MoR **T3** |
| **WAF** | Common IR subset **T2** · managed ruleset contents **T3** |
| **CDN** | Purge + RFC 9213 directives **T2** · bespoke cache-key manipulation **T3** raw |

---

## Cross-cutting mechanisms

Build these **with** the first connector, not after. If Cloudflare's `proxied` is handled as a special case before the general mechanism exists, every subsequent connector will be a special case too.

**Three layers on every normalized object**

1. **Core** — guaranteed across all connectors bound to the capability. Fully typed, fully portable.
2. **Extensions** — namespaced (`ext.cloudflare.*`) and **declared, not merely permitted**. Each connector publishes a JSON Schema. Declared extensions are renderable, validatable on write, and — critically — *enumerable*.
3. **Raw** — untouched provider response, read-only, always present. You will need it constantly.

**Portability ledger.** You can't prevent lock-in through extensions; you can make it measurable. Every extension carries a portability annotation (`standard` / `common` / `proprietary`). Query "which resources use extensions with no equivalent on target provider Y" and get a concrete migration report *before* you're committed. Extension usage becomes a number you watch trend.

**Capability declarations.** Connectors publish feature flags and limits — `dns.supports: [wildcard, caa, alias]`, `edge.limits: {cpu_ms, bundle_bytes, subrequests}` — so the UI grays out what will fail and builds validate locally rather than at the provider.

**Linked writes.** A connector must be able to declare that writing capability A also mutates capability B's resources (edge_proxy → DNS record). Surface the coupled change in the UI before apply.

**State.** Read-through cache, never source of truth. Always re-read before a write, show drift, reconcile toward the provider. Webhooks for invalidation where available.

**Credentials.** Envelope encryption via KMS (or SOPS/age self-hosted), one data key per provider account. Store token scope metadata so the UI can gray out operations that will 403. Audit every write with actor, provider, and diff.

---

## Build order

1. **DNS with two providers** (Cloudflare + one other). T1 with a second provider from day one is what forces an honest abstraction. Ship the write path and audit log, not just reads.
2. **Extension mechanism + `edge_proxy` capability** in the same pass — `proxied` is the forcing function for the general case.
3. **Uptime monitoring** (T4) alongside. A few hundred lines, exercises the job runner and alerting paths you'll need everywhere, useful with zero connectors attached.

Steps 1 and 3 together validate the load-bearing architectural claim: that a T1 connector and a T4 service sit behind the same capability registry, so the dashboard doesn't care whether `dns` resolves to Cloudflare or `uptime` resolves to your own checker.

Then add capabilities one at a time, cheapest-standard-first: object storage (S3), TLS (ACME), containers (OCI).