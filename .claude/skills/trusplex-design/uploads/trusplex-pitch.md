# Trusplex

**One contract over every provider. One dashboard for the operator. One surface the agent can actually see.**

*Product pitch & description — v0.1*

---

## The one-liner

Trusplex is a provider-agnostic control plane for web operations. It puts every provider in your stack behind one typed contract, gives you a dashboard where you can do 95% of your operational work, and exposes that same normalized state to an AI agent — which can finally read your whole project and write to it safely.

**Your AI can already build the app. Trusplex is how it can see the app running.**

---

## 1. The problem: you are the integration layer

Something broke in the last two years, and nobody has fixed it.

Writing the application got roughly ten times cheaper. Operating it got no cheaper at all. A solo developer can now ship a product that would have taken a team of four, and then spends their week doing the thing the agent can't touch: clicking through Cloudflare to fix a CNAME, hunting for which of three dashboards holds the env var that's set in preview but not production, checking whether the DMARC policy is still at `p=none`, purging a cache, rotating a token, reading a build log in one tab and a runtime log in another.

That's the first failure — **operational toil that didn't shrink when building did.**

The second failure is worse, and it's the one that actually costs you hours. When you ask an AI to debug a live system, it is working in a room with no windows. It sees your repository. It does not see your DNS records, your deployed environment variables, your WAF rules, your certificate expiry, your bounce rate, your last five deploys, or the fact that the deploy succeeded while the DNS record still points at the old origin. So it guesses, you paste a dashboard screenshot, it guesses again, you paste a log, it guesses again.

**You are the integration layer.** You are the sensor, the API, and the message bus between a capable reasoning engine and a system it is structurally blind to. Every round-trip is you, manually, moving state from one provider's dashboard into a chat window.

Bolting on per-vendor MCP servers doesn't fix this — it moves the failure. Each tool definition costs 100–500 tokens; five servers of thirty tools each burns 30–60k tokens before you've said a word. A single Playwright MCP has been measured eating 22% of a 200k context. And the agent that gets all of them gets thirty different schemas with no shared vocabulary: no common idea of "a DNS record," no way to join a deploy to the domain it serves, no way to know that flipping a CDN setting will silently rewrite a DNS record.

Trusplex removes you from the middle.

---

## 2. Why now

Three things converged, and they point at the same missing layer.

**Agents became competent at code and stayed blind to infrastructure.** The bottleneck moved from *can I build it* to *can I see it*. The market has responded with a wave of AI-SRE tools — Resolve AI at a $1B valuation, Traversal at $48M — that diagnose incidents *downstream*. They consume normalized state. Almost nobody is producing it.

**The best evidence for this thesis is a vendor's own engineering decision.** Cloudflare's API MCP server covers 2,500+ endpoints through exactly two tools, `search()` and `execute()`, at roughly 1,000 tokens — and Cloudflare notes that exposing every endpoint natively would cost over a million. That is a thousandfold improvement from one deliberate normalization layer, *for a single vendor*. A modern web stack has twenty of them.

**Provider sprawl is now the default, not the exception.** The reference stack is no longer "a server." It's Vercel plus Cloudflare plus Neon plus Resend plus Stripe plus Sentry plus GitHub plus an S3-compatible bucket plus a registrar plus an auth provider. Each one is genuinely better than the monolith it replaced. Together, they are an unmanaged surface with no single view and no single audit log.

The infrastructure to fix this exists and is stable. DNS is RFC 1035. Object storage is the S3 API. Certificates are ACME. Email is SMTP. Containers are OCI. Auth is OIDC. Cost is converging on FOCUS. The standards are there — **nobody has assembled them into an operator's control plane.**

---

## 3. What Trusplex is

Four mechanisms. The first three are the product; the fourth is why it can't be copied by an incumbent.

### 3.1 Capabilities, not vendors

The unit of the system is the **capability** — `dns`, `object_storage`, `tls`, `email_sending`, `uptime`, `feature_flags` — never the product or the company. A provider is a bundle of capability implementations plus a per-account toggle of which ones are live. Cloudflare isn't "Cloudflare"; it's an implementation of `dns` and `cdn_cache` and `edge_functions` and `object_storage`, any of which you can swap independently.

Every capability sits in one of four honest tiers:

| Tier | Posture | Meaning | Examples |
|---|---|---|---|
| **T1 — Normalize** | Full typed common interface | A real cross-vendor standard exists and will hold | DNS, S3, ACME, SMTP, OIDC, Postgres wire, OCI |
| **T2 — Wrap** | Normalize the verbs, declare the config | Lifecycle normalizes; provider config doesn't | Serverless deploys, edge functions, CI/CD, secrets, CDN purge |
| **T3 — Passthrough** | Provider-shaped UI, no pretense | Irreducible. Registered for discoverability, not abstracted | Durable Objects, WAF ruleset bodies, payment write paths |
| **T4 — Capture** | Own the implementation, emit a standard | No cross-vendor schema exists, the data is yours, and building beats abstracting | Uptime, error tracking, feature flags, backups, test history, SEO |

The tiering is the intellectual honesty of the system. Fifteen years of failed abstraction libraries — libcloud, jclouds, Deltacloud, Fog — died in the lowest-common-denominator trap: they reduced every provider to the shared subset and stripped out the exact features people pay for. Trusplex refuses that trade by admitting up front which capabilities genuinely normalize and which never will.

### 3.2 Three layers on every object

Every normalized object carries:

1. **Core** — guaranteed across every connector bound to that capability. Fully typed, fully portable.
2. **Extensions** — namespaced (`ext.cloudflare.*`) and **declared, not merely permitted**. Each connector publishes a JSON Schema, so extensions are renderable, validatable on write, and enumerable.
3. **Raw** — the untouched provider response, read-only, always present.

This is what separates Trusplex from an escape-hatch wrapper. In a passthrough-style unified API, the moment you leave the common model you're back to learning each vendor's API by hand. Here, the proprietary surface is *typed and countable* rather than hidden or dumped into an untyped blob.

Two supporting mechanisms make writes safe rather than merely possible:

- **Linked writes.** A connector declares that writing capability A also mutates capability B. Cloudflare's `proxied` flag is not a DNS field — it's a CDN toggle fused into a DNS record — so `edge_proxy` is modeled as its own capability with a declared linkage, and the coupled change is surfaced in the UI before apply. **An agent cannot silently mutate your DNS while flipping a CDN setting.**
- **State as read-through cache, never source of truth.** Always re-read before a write, show drift, reconcile toward the provider, audit every write with actor, provider, and diff.

### 3.3 The portability ledger

Every extension carries a portability annotation: `standard`, `common`, or `proprietary`.

That single field turns lock-in from a feeling you get at 2am into a number you can query. *Which of my resources use extensions with no equivalent on Provider Y?* Answer: a concrete migration report, generated before you're committed, showing exactly what blocks and what carries over. Extension usage becomes a metric you watch trend.

No shipping product does this. Vendor lock-in "scoring" exists today only as consulting frameworks, marketing self-assessments, and one patent. **This is the most novel mechanism in the system, and it's the marketing lead.**

It is also the credibility test. An anti-lock-in product that measures your lock-in *to other people* while quietly building lock-in to itself is a con. That's why Trusplex is Capture-by-default rather than build-nothing: own the implementation, emit an open standard, let anyone swap in or out. Uptime emits OTLP. Error tracking speaks the Sentry envelope protocol. Feature flags implement OpenFeature. Scanning emits SARIF. Backups are `pg_dump` to S3. **The strongest anti-lock-in stance available is owning the implementation while emitting a standard someone else can consume.**

### 3.4 One agent surface, not thirty

Because every provider is already behind a typed capability contract, the agent interface is small by construction. Not thirty MCP servers with three hundred tools and no shared vocabulary — one normalized surface with cross-provider joins, declared linked writes, capability declarations that tell the agent what will fail *before* it tries, and an audit log on every mutation.

The existing MCP gateways aggregate. They reduce tool count, add auth, add observability. **Aggregation is not normalization.** Thirty aggregated servers are still thirty schemas. Trusplex is the layer that gives an agent one contract, one state model, and one place to be held accountable.

---

## 4. What it feels like

**Launching.** A new project needs a domain, a zone, a certificate, a bucket, a container, environment variables in two environments, an uptime check, and correct SPF/DKIM/DMARC. Today that's six dashboards and an hour of tab-switching, with the DMARC record quietly wrong. In Trusplex it's one screen, one audit trail, and a validator that knows `p=none` isn't finished.

**Debugging at 2am.** The site is up, the deploy went green, and email is silently failing. You ask the agent. It queries typed cross-provider state instead of asking you for screenshots, finds that the sending domain's DKIM record was never propagated after last week's registrar move, proposes a diff, shows you that applying it also touches the `edge_proxy`-linked record, and waits for approval. You approve. It applies. It's logged. **The round-trip that used to cost forty minutes of copy-paste costs one message.**

**Quoting a migration.** A client wants off a provider. You query the portability ledger: fourteen resources use proprietary extensions, three of them are hard blockers, everything else carries. You have a scoped, defensible proposal in an afternoon — and for an agency, that report is a billable deliverable, not just an internal artifact.

---

## 5. Who this is for

**The Operator (beachhead).** One person running three to fifteen projects across eight to twenty providers — indie founders, solo consultants, technical operators who ship. They have real operational surface and zero platform team. Every existing tool in this space is either read-only, enterprise-priced, or assumes they own the runtime. This persona is currently served by nothing, and it is also *us* — v1 is built for and validated against a real working stack before it is sold to anyone.

**The Small Studio or Agency (first revenue).** Five to forty client sites, mostly inherited, each on someone else's stack, with client offboarding and handover as a recurring nightmare. They already bill for the work Trusplex compresses. The portability ledger converts directly into a service line. Per-seat pricing is proven with this buyer, and clean audit logs are a client-trust asset.

**The Platform Team of One (expansion).** The single engineer inside a mid-sized company who owns "all the infra stuff." Backstage needs three to five FTEs to run; Port and Cortex are priced for organizations. This person needs the same thing the solo operator does, plus SSO, RBAC, and audit — the classic upsell that monetizes in every comparable.

**And a second user class that isn't human.** The agent is a first-class consumer of Trusplex, and increasingly the majority consumer. This shapes the product: the API is designed to be legible to a model, not just callable by one, and its safety properties — linked writes, capability declarations, mandatory audit, drift detection — exist because the caller may be autonomous.

---

## 6. Why anyone should care

The pieces of this have all been built. **Nobody has assembled them, and the specific combination is open.**

| Category | Representative | What they own | What they leave open |
|---|---|---|---|
| SQL over cloud APIs | Steampipe / Turbot | The read layer, at real scale (155+ plugins, 2000+ tables) | Read-only. Provider-shaped tables, no common typed object, no writes, no audit, no lock-in scoring, not a daily ops surface |
| Internal developer portals | Backstage, Port, Cortex | Service catalogs for platform teams | Designed and priced for orgs serving other developers. They catalog services; they don't normalize capabilities |
| Multi-cloud control planes | Crossplane, Pulumi, Terraform | Provisioning and reconciliation | Day-0 provisioning, not day-2 operations. Code/YAML-first, and they assume Kubernetes or a full IaC commitment |
| Solo-dev PaaS | Coolify, Forge, Ploi, Dokploy | Deploying to servers you own | They own the runtime. They don't orchestrate *other people's* managed services |
| Unified SaaS APIs | Merge, Apideck, Nango | Proof the architecture works commercially | Wrong domain — CRM and HRIS, not infrastructure |
| MCP gateways | Composio, Lunar, Context Forge | Tool aggregation, routing, auth | Aggregate without normalizing. Thirty servers, thirty schemas, no cross-provider joins, no linked-write safety |
| AI-SRE | Resolve, Traversal, Cleric | Incident diagnosis and resolution | Downstream consumers of exactly the state Trusplex emits. Complementary, not competing |

Four claims, and each one is a gap somebody else left:

1. **Capability-first, not vendor-first.** Everyone else organizes by who you're paying. That's why you can't swap anything.
2. **Write-safe, not read-only.** The closest competitor stops at the query. Trusplex ships the write path, the audit log, drift detection, and linked-write safety.
3. **Portability as a number, not a promise.** Nobody is shipping this, and incumbents are structurally disincentivized to — no provider will ever build the tool that scores how hard it is to leave them.
4. **Built for one operator, not a platform team.** Every IDP ignores this segment because it doesn't look like enterprise revenue. It's a wedge, and the state it accumulates is what makes the eventual upsell durable.

---

## 7. What Trusplex is not

- **Not a PaaS or a host.** It doesn't run your code. It orchestrates the providers that do.
- **Not an IaC replacement.** Terraform and Pulumi describe desired infrastructure in code. Trusplex is the day-2 operations surface across capabilities those tools never model — deliverability, cache, uptime, consent, SEO, flags.
- **Not a lowest-common-denominator wrapper.** The raw provider response is always present and extensions are typed. This is the failure mode that killed the predecessors, and the architecture is a direct response to it.
- **Not an incident-response AI.** It's the substrate those tools should be reading from.
- **Not a vendor-neutrality theater project.** Where we own the implementation, we emit an open standard, and you can leave with your data.

---

## 8. The name

**Trusplex** = *truss* + *plexus / multiplex*.

A **truss** carries load precisely because its members are triangulated and each one's role is known — every member is in defined tension or compression. That's the typed capability contract: structure that holds because nothing in it is ambiguous.

**Plexus** is Latin for a braid or interwoven network. **Multiplex** is many signals sharing one channel. That's the integration layer: twenty providers, one contract, one channel.

It survives the two transitions that break most names in this category. It isn't boxed to a capability, so it still fits when the product spans DNS through observability through feature flags. And it isn't tied to a single stack or vendor, which matters when the whole thesis is provider-agnosticism. It also avoids every exhausted pattern in the space — no `-ly`, no `-ify`, no `Cloud-`, no `-Ops`, no `Plane`, no `Forge`, no `Deploy`, no `Kube`.

---

## 9. How it makes money

The pricing principle is one line: **charge for the operator and for the agent, never for breadth.** Breadth *is* the product.

That rules out the two obvious metrics. Per-resource pricing is the model that generated the loudest backlash against HCP Terraform's RUM — charging the same for a zero-cost DNS record as for a large instance, and making bills unforecastable. Per-connected-provider is the Merge model that reaches roughly $65k/mo at a thousand connections. Both actively tax the behavior this product exists to encourage.

The shape:

- **Self-host: $0.** Full single-operator capability. A proprietary anti-lock-in tool is a contradiction users will punish, and self-hosting has to be a real option for the thesis to be believed. Source-available under FSL with delayed open-source publication, or permissive — decided deliberately and communicated early. Sentry's path from Fair Source to $100M ARR and 10,000+ self-hosted orgs is the template.
- **Solo Cloud: ~$10–20/mo.** Matches the Coolify / Forge / Ploi price psychology this audience already carries.
- **Team / Agency: ~$25–40/seat/mo.** Unlimited providers, more projects and clients, SSO, RBAC, a larger agent pool. This is where revenue starts.
- **Enterprise: custom.** Full portability ledger and migration reporting, advanced RBAC, on-prem/BYOC, managed provider-contract updates.
- **Agent credits: prepaid, metered on write-actions and reconciliations, with hard spend guardrails.** Reads stay effectively free — the entire point is to encourage the complete view.

---

## 10. What could kill this

**Maintenance asymmetry.** This is the risk that killed libcloud and jclouds: every provider API change breaks a connector, contributors only care about the one connector they use, and nobody owns the whole. It is inherited and unsolved, and it has to be budgeted for rather than hand-waved. Mitigations: contract tests per connector, capability declarations that fail loudly instead of silently, "managed provider-contract updates" as an explicit paid feature, and a T4-by-default posture that reduces total external surface.

**The lowest-common-denominator trap.** Mitigated by architecture — declared extensions plus always-present raw — but it has to be enforced at every connector, and the temptation to smooth over a difference will show up on connector two.

**Write safety.** Read-only tools can't destroy a production zone. This one can. Drift detection, mandatory pre-apply diffs, linked-write disclosure, scope metadata so the UI grays out what will 403, and a complete audit log aren't features here — they're the license to operate.

**Solo willingness-to-pay.** The beachhead persona has near-zero WTP. The free tier has to be a real daily driver, and the ladder has to convert as they add seats, clients, and agents.

**An incumbent moves.** If Turbot ships writes plus normalization plus lock-in scoring, the read-layer gap closes and the answer is to push harder on solo/agency UX and agent safety. If a major provider ships a cross-provider normalized MCP layer, the agent wedge narrows and the answer is portability — the one thing no provider will ever build against itself.

---

## 11. What v1 is

The build order is chosen to force honesty early rather than to demo well.

1. **DNS with two providers from day one** (Cloudflare plus one other), including the write path and the audit log. A single-provider T1 abstraction is a lie you don't discover for six months; a second provider forces the interface to be real immediately.
2. **The extension mechanism and the `edge_proxy` capability in the same pass.** Cloudflare's `proxied` flag is the forcing function for the general case. If it's handled as a special case before the general mechanism exists, every subsequent connector becomes a special case too.
3. **Uptime monitoring (T4) alongside.** A few hundred lines, useful with zero connectors attached, and it exercises the job runner and alerting paths that everything else will need.

Steps 1 and 3 together validate the load-bearing architectural claim: **a T1 connector and a T4 owned service sit behind the same capability registry, so the dashboard doesn't care whether `dns` resolves to Cloudflare or `uptime` resolves to our own checker.** If that holds, everything after it is addition rather than redesign.

Then capabilities one at a time, cheapest-standard-first: object storage (S3), TLS (ACME), containers (OCI).

**How we'll know it's working:**

- Percentage of operational actions completed in Trusplex rather than a provider dashboard. Target: 95%.
- Debug round-trips per incident — the copy-paste count. Target: approaching zero.
- Tools presented to the agent, and tokens per session, benchmarked against the naive multi-MCP baseline.
- Successful-reconciliation rate on agent-initiated writes.
- Extension portability ratio across managed resources — our own lock-in, measured by our own ledger, published.

---

## Appendix — open items

- **Trademark and domain clearance.** "Plex" carries a real collision risk in software (Plex, Inc. holds marks in the technology/software classes; Plexus is also live commercially). Run live USPTO and EUIPO searches before committing, and secure the .com if reachable. Launch on .dev or .sh, which read as credible to developers; avoid .io as the primary anchor given the unresolved Chagos sovereignty question and its dependency on the ISO 3166-1 code — a brand whose entire thesis is longevity shouldn't sit on a TLD with a multi-year wind-down risk.
- **License selection** — FSL with delayed open-source publication versus permissive. Decide before the first public commit and state it plainly; the backlash to a late change is worse than the constraint of an early one.
- **Spec revision numbers** throughout the capability map should be re-verified at implementation time. The standards are stable; the revision numbers move.
