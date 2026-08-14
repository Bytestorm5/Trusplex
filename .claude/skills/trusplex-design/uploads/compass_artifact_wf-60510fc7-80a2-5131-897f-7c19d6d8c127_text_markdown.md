# Market, Competitive & Positioning Analysis: A Provider-Agnostic Web-Dev Control Plane

## TL;DR
- **Has it been done? Partly, never wholly.** The individual pieces — unified APIs (Merge, Apideck, Nango), SQL-over-cloud-APIs (Steampipe/Turbot, the closest structural analogue), IDPs (Backstage, Port, Cortex), multi-cloud control planes (Crossplane, Pulumi), and per-vendor MCP servers — all exist. But nobody has combined capability-based (not vendor-based) normalization + a queryable portability ledger + AI-legible unified state aimed at the solo dev / small agency. The strongest single competitor is Steampipe/Turbot (read layer only); the clearest open gap is a normalized, write-safe, AI-facing control plane for the individual operator.
- **Pricing: avoid per-resource and per-connected-provider metrics — they punish exactly the breadth that is your product.** Go open-core/Fair-Source (self-host free), monetize hosted cloud + team/enterprise features (SSO, RBAC, audit, the portability ledger), and use a hybrid seat + metered-agent-action model. Anchor a solo tier near $0–20/mo (matching Coolify/Ploi/Forge psychology) and a team tier per-seat with an agent-action meter.
- **Branding: the space is saturated; avoid "-ly/-ify/Cloud-/Ops/Plane/Forge/Deploy."** Favor an invented/brandable or Latin-metaphor mark that survives the "one contract over many providers / portability" thesis and does not box you into a single capability. Buy a .com if reachable; .dev and .sh read as credible to developers; treat .io as a medium-term risk because of the Chagos sovereignty transfer.

---

## SECTION 1 — PRIOR ART: HAS THIS BEEN DONE?

### 1.1 The historical warning: "one API to rule them all" has failed repeatedly
The single most important prior-art signal is that generalized cross-provider abstraction libraries have been tried for ~15 years and stalled. Apache **libcloud** (started 2009) and Apache **jclouds** both built unified cross-cloud APIs and both explicitly describe themselves as a "lowest common denominator": functionality not shared across providers is only reachable through `ex_`-prefixed "extension methods," and libcloud's own docs warn those extensions "make switching or working with multiple providers harder." Libcloud is now issuing public calls for maintainers, noting the driver/adapter pattern means contributors only care about the one driver they use — the structural reason these projects decay. Deltacloud, Fog, Aeolus, and Simple Cloud API followed similar arcs.

**Why they stalled — and what this concept must do differently:**
1. **Lowest-common-denominator trap.** Reducing everything to a shared subset strips the differentiating features people actually pay providers for. *This concept's answer:* the three-layer object model (Core / declared namespaced Extensions with published JSON Schema / raw provider response) explicitly rejects LCD — the raw response is always present and extensions are typed, not hidden.
2. **Maintenance asymmetry.** Every provider API change breaks a driver; nobody owns the whole. This is an unsolved structural risk this product inherits and must budget for.
3. **Weak value at the base layer.** A code library saves a few SDK imports. *This concept's answer:* the value is the unified dashboard + queryable state + AI legibility + portability measurement, not the abstraction per se.

The lesson: abstraction-as-a-library failed; abstraction-as-a-control-plane-with-state-and-a-UI (the Kubernetes/Steampipe pattern) is the version that has legs.

### 1.2 The closest structural analogue: Steampipe / Turbot (SQL over cloud APIs)
**This is the most serious existing prior art for the data/read layer and must be taken seriously.** Steampipe (open source, built by Turbot) embeds Postgres and uses Foreign Data Wrappers to map provider APIs to SQL tables — "select * from cloud." It hit **v1.0 in October 2024** across "116 plugins, and 44 mods," and the Steampipe Hub now lists **155 plugins** exposing "more than 2000 tables in all," covering AWS, Azure, GCP, Cloudflare, GitHub, Kubernetes, Gandi (domains), WHOIS/DNS, Stripe, and more. Turbot ships MCP servers for AI-agent integration, and Turbot Pipes is the paid hosted layer.

**Where Steampipe stops short of this concept:**
- **Read-only, zero-ETL.** It queries live and discards; it is "the universal interface to APIs" for *reads*, not a write control plane with audit logs, linked writes, or drift reconciliation.
- **No normalization across vendors into a common typed object.** Each plugin exposes provider-shaped tables; there is no Core/Extension/raw three-layer contract, no cross-vendor "DNS record" type.
- **No portability ledger.** It can inventory but doesn't score or annotate lock-in.
- **Not aimed at the solo operator's daily ops dashboard.** It's an analyst/security/compliance tool.

Verdict: Steampipe proves the "unify many provider APIs behind one queryable interface" thesis is real and valued — but it validates the read layer only. The write-safety, normalization, and portability pieces are open.

### 1.3 Internal Developer Platforms / Portals (IDPs)
Backstage (Spotify → CNCF, 3,000+ adopters, 250+ plugins) created the category but is a framework with a notorious "TypeScript tax" — commonly cited as needing 3–5 FTEs (some orgs 12) to run, and Zalando reportedly spent $4M+ over four years before open-sourcing the work that became Backstage. Commercial IDPs — **Port**, **Cortex**, **OpsLevel**, **Roadie** (managed Backstage), **Humanitec**, **Atlassian Compass**, **Harness IDP** — target enterprise platform teams. The category tailwind is real: Gartner forecasts that "By 2026, 80% of large software engineering organizations will establish platform engineering teams as internal providers of reusable services, components and tools for application delivery — up from 45% in 2022."

**The critical gap:** every one of these is priced and designed for platform teams serving *other developers* inside a company. None target the solo dev or the small web agency, and none do provider-agnostic capability normalization — they catalog services and automate provisioning, they don't present a normalized cross-vendor "DNS/TLS/object-storage/email" contract. The "IDP for one person / small agency" niche is genuinely underserved.

### 1.4 Infrastructure abstraction / multi-cloud control planes
Crossplane (CNCF Graduated) and KubeVela/OAM (CNCF Incubating) are the mature "universal control plane" players, but they are Kubernetes-native and aimed at platform engineering — you model infrastructure as Kubernetes CRDs with continuous reconciliation. Score.dev and Radius push workload-centric abstraction. Pulumi, Terraform/OpenTofu, SST/Ion, Encore, Nitric, Winglang, Dagger occupy the IaC/framework space. These share this concept's "reconcile desired vs actual" DNA but:
- They abstract **provisioning**, not day-2 **operations across web-dev capabilities** (email deliverability, DNS, CDN cache, uptime, SEO, cookie consent).
- They are code/YAML-first, not a dashboard where a human does 95% of work.
- They assume Kubernetes or a full IaC commitment — far too heavy for a solo dev with a Vercel + Cloudflare + Neon + Stripe stack.

### 1.5 Unified-API / integration-layer plays
Merge.dev, Apideck, Nango, Paragon, Unified.to normalize *SaaS business APIs* (CRM, HRIS, accounting) — the exact structural pattern this concept applies to *infrastructure*. Their existence proves the "normalized common model + typed extensions + passthrough escape hatch" architecture works commercially. But none cover infra/web-dev providers, and Nango's own writing highlights the escape-hatch problem: when the unified model doesn't cover an endpoint, passthrough forces you to learn each provider's API anyway — the exact problem the three-layer model is designed to mitigate. CloudQuery and Fivetran/Airbyte cover infra *metadata sync* but, like Steampipe, are read/inventory plays.

### 1.6 Solo-dev / indie ops dashboards
Coolify, Dokploy, CapRover, Dokku, Kamal, Easypanel, and the Laravel Forge / Ploi / RunCloud / SpinupWP family are the tools this audience actually uses. **But they are almost all "PaaS on your own VPS" — they deploy Docker/apps to servers you own; they do NOT normalize across managed providers (Vercel, Cloudflare, Neon, Resend, Stripe).** Coolify (44k+ GitHub stars, Apache-2.0) is the reference point for licensing and price psychology (self-host free; Cloud $5/mo for 2 servers). This is a different axis: they own the runtime; this concept orchestrates *other people's* managed services. No one here offers cross-provider capability normalization.

### 1.7 Agency / freelancer web-ops dashboards
ManageWP, MainWP, InfiniteWP, Jetpack Manage, Cloudways manage fleets of (mostly WordPress) sites — updates, uptime, backups, client billing. They are capability-narrow (WP-centric) and provider-narrow. The agency persona is real and monetizes, but no incumbent offers the provider-agnostic, capability-tiered breadth described here.

### 1.8 The AI/agent axis — the newest and most decisive
Per-vendor MCP servers now exist for essentially every provider in the stack: Cloudflare, AWS (GA May 2026, fronting 15,000+ API operations), Vercel, Netlify, Neon, Supabase, GitHub, Stripe, Sentry, Grafana, Railway, Render, Terraform, Kubernetes. Registries/gateways proliferate: Smithery, Composio, Glama, Docker MCP Catalog, Pipedream MCP, Zapier MCP, Klavis, Metorial, MintMCP, Obot, plus 22,000+ servers catalogued (PulseMCP).

**Does this obviate or validate the product? Strongly validates it.** The evidence on MCP "tool-space interference" / context bloat is overwhelming and consistent:
- Each tool definition consumes ~100–500 tokens; 5 servers × ~30 tools each = 150 definitions = ~30,000–60,000 tokens burned before the first user message (Lunar.dev, MindStudio analyses).
- A single Playwright MCP consumed ~22% of a 200K context in a documented Claude Code case.
- AWS, Anthropic, and multiple engineering blogs document that too many tools cause "tool confusion," hallucinated tool names, wrong parameters, and "lost in the middle" degradation.
- An entire product category has sprung up to fix this: MCP gateways/aggregators (TrueFoundry, Composio, IBM Context Forge, Microsoft MCP Gateway, Lunar.dev MCPX, Obot, Nexus-MCP) that aggregate + route + progressively disclose tools.

**The single most powerful piece of evidence for this product's thesis comes from Cloudflare's own MCP design.** Rather than exposing every endpoint as a tool, Cloudflare's API MCP server "provides access to the entire Cloudflare API — over 2,500 endpoints … through just two tools: `search()` and `execute()` … uses approximately 1,000 tokens," and Cloudflare notes that "an equivalent MCP server that exposed every endpoint as a native tool would consume over 1 million tokens." That is a ~1,000× context reduction from a deliberate abstraction/normalization layer — for a *single* vendor. Multiply the problem across 20–30 vendors and the case for a normalized, cross-provider control surface becomes self-evident.

**Crucially, the existing gateways aggregate but do not normalize.** They reduce tool count and add auth/observability, but 30 aggregated MCP servers are still 30 different schemas with no cross-provider joins, no common "DNS record" type, no linked-write safety, no portability annotation. That is exactly the gap this concept fills: a *normalized* (not merely aggregated) layer that gives an agent one typed contract, cross-provider state, and write audit. I found no product building a normalized MCP/control layer over infrastructure at the capability level — this is the whitespace.

The AI-SRE / agentic-ops wave is adjacent but points *downstream* — these tools diagnose/resolve incidents after the fact:
- **Traversal** raised "$48 million across seed and Series A funding rounds, led by Sequoia and Kleiner Perkins, with participation from NFDG and Hanabi" (launch June 2025), later joined by a strategic investment from Amex Ventures.
- **Resolve AI** raised "$125 million in a non-blended Series A funding at a $1 billion valuation, led by Lightspeed Venture Partners" (first reported by TechCrunch Dec 19, 2025; formal release Feb 4, 2026), bringing total raised above $150M against ARR reportedly ~$4M. (Note: some secondary blogs cite a "$250M" figure — that appears erroneous.)
- **Cleric**, **NeuBird/Hawkeye** (~$22.5M), **incident.io AI**, and **Datadog Bits AI SRE** (GA Dec 2025) round out the field.

These are complementary consumers of exactly the normalized state this product would emit, not competitors for the control-plane role.

### 1.9 Portability ledger / lock-in scoring prior art
Vendor lock-in "scoring" appears only as manual/consulting frameworks and marketing self-assessments (Orchestra's "vendor lock-in scores," Zero Trust "LIRI" templates, Nutanix "ecosystem certifications," a USPTO patent for a "cloud portability code scanning tool"). **No shipping product turns lock-in into a live, queryable, per-object number tied to a migration report.** The portability ledger is the most genuinely novel mechanism in this concept.

### 1.10 Verdict
- **Well-trodden:** the read/inventory layer (Steampipe/Turbot own it), unified-API architecture (Merge/Apideck/Nango proved it in SaaS), IDP cataloging (Backstage/Port/Cortex), IaC provisioning (Crossplane/Pulumi/Terraform), PaaS-on-your-VPS for solo devs (Coolify/Forge), per-vendor MCP.
- **Genuinely novel / underserved:** (1) capability-based normalization with the three-layer typed object model applied to the *full web-dev operations surface* (not just compute); (2) the queryable **portability ledger**; (3) a *normalized* (not aggregated) AI/agent control surface with linked-write safety and audit; (4) aiming all of this at the **solo dev / small agency**, a segment every IDP ignores.
- **Strongest single competitor:** Steampipe/Turbot Pipes (closest on unified data), with Backstage/Port as the closest on the "single pane" dashboard idea.
- **Clearest open gap:** a write-safe, normalized, AI-legible, portability-aware control plane for the individual operator across managed providers.
- **Biggest risk:** the libcloud/jclouds maintenance-asymmetry problem — keeping dozens of provider contracts current is the thing that killed the predecessors.

---

## SECTION 2 — PRICING STRATEGY

### 2.1 What comparables actually charge (2025–2026)
**IDPs (per-seat, the enterprise ceiling):**
- Port: free tier up to 15 seats / 10K entities / 500 automation runs; paid on a seat-plus-entity model, roughly $30K–$250K/yr for a 100-engineer org (third-party estimate). A "seat" = any authenticated user or service account.
- Cortex: ~$65/user/month (its own Forrester TEI average).
- OpsLevel: positioned ~half of Cortex (~$30–35/user/mo range).
- Humanitec: custom enterprise only.

**Unified APIs (the per-connection cautionary tale):**
- Merge.dev: Launch plan ~$650/mo for up to 10 production linked accounts (first 3 free); per-connection pricing reportedly reaches ~$65K/mo at 1,000 connections.
- Apideck: consumer-based from ~$599/mo, plus per-API-request usage.
- Nango: open-source/source-available (Elastic License); self-host free tier; cloud from ~$50/mo — explicitly markets "no per-connection pricing compounding against you."

**IaC / control planes (the per-resource cautionary tale):**
- HashiCorp HCP Terraform: free up to 500 managed resources; then Essentials $0.10/resource/mo, Standard $0.47/resource/mo, Premium $0.99/resource/mo ("resources under management" / RUM). HashiCorp's own example: 1,000 resources 24×7 ≈ $97.85/mo on Essentials.
- Pulumi Cloud: credits where 1 credit = 1 resource managed 1 hour ($1/credit face value); Team ~$40/mo base + ~$0.18/resource/mo; Enterprise ~$400/mo base + ~$0.365/resource/mo; Business Critical from ~$50K/yr.
- Spacelift: worker/concurrency-based (NOT per-resource); free tier, entry paid tier roughly $20K/yr, workers billed even when idle.
- env0: per-successful-apply / per-environment; free tier (250 runs/mo, 30 environments); entry paid ~$1,500/mo.
- Vantage (cost tool): billed on tracked cloud spend, unlimited users — free up to $2,500 tracked spend, ~$30–50/mo to $7,500, ~$200–250/mo to $20K.

**Solo-dev tools (the price-psychology floor):**
- Coolify: self-host free (Apache-2.0); Cloud $5/mo for 2 servers, +$3/server.
- Dokploy: cloud from ~$4.50/server/mo; self-host free.
- Laravel Forge: Hobby ~$12/mo, Growth ~$19/mo, Business ~$39/mo.
- Ploi: Core free (since Aug 2025), paid from ~€8/mo (unlimited servers).
- RunCloud: ~$8/mo Essentials, ~$19 Pro, ~$49 Business.

### 2.2 The value-metric decision (and failure modes)
- **Per-resource / per-managed-object:** *Reject.* This is the single worst fit. It is precisely the model that has generated the loudest backlash against HCP Terraform (RUM) — critics note it "actively discourages Terraform usage," charges the same fee for a zero-cost DNS record as for a big instance ("imagine being charged $0.10 per database row"), and makes bills unforecastable (one documented user pays $1,300/mo to operate infra that costs $700/mo to host). This product *wants* users to bring more resources and providers under management; taxing that behavior is self-defeating.
- **Per-connected-provider-account:** *Reject as core metric.* Breadth across providers *is* the product; charging per connection (the Merge model that hits ~$65K/mo at 1,000 connections) directly discourages the multi-provider adoption you're selling. Nango's whole pitch is escaping this.
- **Per-seat:** *Use, but only above the solo tier.* Fails for the solo operator (they are one seat and won't pay enterprise per-seat rates) but is the proven metric for agencies/teams and the natural enterprise ceiling (Cortex/Port).
- **Per-project/site or per-environment:** *Reasonable secondary metric* for agencies (aligns with how they bill clients) — but keep generous so it doesn't punish breadth.
- **Usage/API-call:** *Reject as primary* (unpredictable, Apideck's known weakness) but essential as the **agent meter** (below).
- **Worker/concurrency (Spacelift model):** avoids the per-resource trap but "leaves the customer always over- or under-provisioned" (Scalr's critique) — poor fit for a bursty solo/agency workload.
- **Recommended primary metric: hybrid seat + metered agent-actions**, with generous project/provider allowances.

### 2.3 The AI-agent pricing dimension
An agent can make orders of magnitude more calls than a human, so a pure human-seat model leaves money on the table and a pure per-call model is unpredictable. The emerging 2025–2026 consensus (Chargebee, Deloitte's ASC 606 guidance on outcome pricing, multiple pricing-vendor analyses) is **credit/consumption + outcome hybrids**: prepaid credits that convert action volume into one currency, sometimes with outcome-based components (charge on a *successful* write/reconciliation). For this product: meter **agent write-actions and reconciliations** (reads stay cheap/free to encourage the "complete view"), sell them as prepaid credits with spend guardrails, and keep human dashboard use on flat seats. This mirrors how agent platforms (Copilot Studio credit packs, Agentforce ~$2/conversation) and billing infra (Chargebee, Nevermined) are converging.

### 2.4 Open-source / licensing go-to-market
Given the product's explicit anti-lock-in thesis and emit-open-standards posture, **an open-core or Fair-Source model is strategically coherent — a proprietary anti-lock-in tool is a contradiction users will punish.** Precedents:
- Coolify (Apache-2.0), Dokploy, Hoppscotch — permissive OSS, monetize hosted cloud.
- Sentry pioneered **Fair Source / FSL** (source-available, converts to Apache-2.0 after 2 years via Delayed Open Source Publication). Sentry states it "recently passed 100,000 cloud customers, and $100 million in annual revenue," with "10,000+ organizations using self-hosted Sentry under FSL" — a proof point that Fair Source can scale to nine-figure revenue. BSL (HashiCorp, later moving toward IBM) and Elastic License are the more restrictive cousins.
- **Backlash is real:** HashiCorp's BSL move spawned the OpenTofu fork; the OSI and figures like Thierry Carrez publicly called FSL/BSL "proprietary gatekeeping wrapped in open-washed clothing." So pick the license deliberately and communicate it early (as GitButler's founder did).

**Recommendation:** self-hostable **core** under a permissive or FSL license (source-available, DOSP to true OSS) so the anti-lock-in promise is credible and self-hosting is free; monetize the hosted control plane, team features (SSO/RBAC/audit — the classic enterprise upsell that monetizes in *every* comp here), managed provider-contract updates, and the portability-ledger/migration-report as a premium capability.

### 2.5 The solo-to-enterprise willingness-to-pay problem
The initial user (solo dev/indie) has near-zero WTP; the eventual buyer (agency, platform team) has far more. Design the ladder so the free/cheap tier is a genuine daily-driver that creates lock-in-to-*you* through accumulated state, then monetize as they add seats, clients, and agents.

### 2.6 Recommended concrete structure
- **Open-source / self-host: $0.** Full single-operator capability. Drives adoption and credibility; matches Coolify/Ploi psychology.
- **Solo Cloud: ~$10–20/mo.** Hosted, one operator, generous provider connections and projects, capped agent credits included. Priced against Forge/Coolify Cloud expectations.
- **Team / Agency: ~$25–40/seat/mo** (or a flat per-agency band), unlimited providers, more projects/clients, larger agent-credit pool, SSO, basic RBAC. This is where real revenue starts.
- **Enterprise: custom**, with the full portability ledger + migration reporting, audit logs, advanced RBAC/SSO, on-prem/BYOC, and support — the tier that captures the Port/Cortex-style ceiling.
- **Agent credits: prepaid, metered on write-actions/reconciliations**, with hard spend guardrails; reads effectively free.
- **Avoid:** per-resource, per-provider-connection, and any metric that grows with the breadth you're trying to encourage.

---

## SECTION 3 — BRANDING, PRODUCT NAME & DOMAIN

### 3.1 Saturated naming patterns to avoid
The devtools/infra space has exhausted these; each already maps to real companies:
- **"-ly" / "-ify":** Spacelift, Netlify, Shipa; feels 2015-era.
- **"Cloud-" / "-cloud":** Pulumi Cloud, Terraform Cloud, Cloud66, Cloudways, CloudBolt.
- **"-Ops":** OpsLevel, the AIOps everything; signals "yet another ops tool."
- **"Plane" / "Control":** Crossplane, Upbound; "control plane" is now generic.
- **"Forge":** Laravel Forge, plus dozens; taken and capability-boxed.
- **"Deploy-" / "-deploy":** Deploynix, Dokploy, deploy-everything.
- **"Stack-" / "-stack":** Stackblitz, Fullstack-everything.
- **"Deck":** Apideck, Deck.co — taken in the exact unified-API niche.
- **"Kube-":** KubeVela, Kuberns, Kubecost — boxes you to Kubernetes.
- **"Pilot / Copilot," "Sync," "Hub," "Base," "Flow," "Orb," "Nimbus,"** single common nouns, and Greek/mythological names (Hermes, Atlas, Argus, Argo — Argo/ArgoCD already huge) are all heavily colonized.

### 3.2 Domain strategy for a developer audience (2025–2026)
- **.com** — still the credibility gold standard and the one to own if an exact or near match is reachable; developers still type it by habit. Registration/renewal ~$10–15/yr.
- **.dev** — Google Registry, launched 2019, **HTTPS-enforced (whole TLD on the HSTS preload list)** which itself signals technical competence. Cheap and credible: registration from ~$6–9, renewals ~$12–13/yr (Cloudflare at-cost $12.20). Excellent for a developer-first product.
- **.sh** — reads as "shell," strong dev credibility (used by temps.sh, many CLIs). Note it shares the same registry family (ICB, via Ascension Island) as .io/.ac.
- **.io** — the de facto startup TLD but **now carries medium-term risk.** On 22 May 2025 the UK and Mauritius signed a treaty transferring sovereignty of the Chagos Archipelago; "British Indian Ocean Territory" is absent from the text, which threatens the ISO 3166-1 "IO" code that .io depends on. ICANN has said ccTLD designation is tied to ISO 3166-1, and historical delistings trigger a multi-year (~5-year) wind-down. As of mid-2025 nothing has technically changed and the registry (Identity Digital) keeps operating, but .io has also seen price increases (~$30–55/yr) and rising competition from .ai. **Recommendation: do not make .io your primary brand anchor for a product whose entire thesis is longevity and anti-lock-in.**
- **.ai** — appropriate given the agent angle but premium-priced (~$70+/yr, 2-yr minimums common) and reads as "AI company" more than "control plane."
- **.app** — HTTPS-enforced like .dev, consumer-app flavor.
- **.so / .co** — brandable .com alternatives (Notion.so precedent); .co is broadly accepted.
- **.run / .build / .new / .tools / .systems / .works** — .run and .build read well for infra/deploy actions; .new is a Google-registry "action" TLD (verb-like); .tools/.systems/.works are cheap and descriptive but read as second-tier.
- **.cloud / .xyz** — .cloud is generic and slightly dated; .xyz is cheap and startup-common but lower trust.

**Practical rule:** secure the **.com** if you can (even as a redirect), launch on **.dev** or **.sh** for dev credibility, and avoid betting the brand on **.io**. Also run a **USPTO/TESS trademark search** and an EUIPO check before committing, and confirm the mark isn't confusingly similar to an existing devtools giant.

### 3.3 Candidate product names
*(Availability must be verified live at a registrar/USPTO — collision notes below are directional from research.)*

**Group A — Invented / brandable (safest against collision, best for the "expand beyond one capability" transition):**
1. **Provix** — from *provider* + *-ix*; evokes breadth over providers. Coined; low collision risk; check .com/.dev.
2. **Contrava** — from *contract*; nods to the "make/accept an API contract with many providers" thesis. Distinctive.
3. **Normis / Normia** — from *normalize*; captures the core mechanism. Short, brandable.
4. **Veyra** — abstract, professional; no capability box; easy to say/spell.
5. **Kaleo** — coined, soft; room to grow across capabilities.

**Group B — Metaphor-based (fits the "single pane / unified control / portability" thesis):**
6. **Lodestar** — the star navigators steer by; evokes a single reference point across many providers. Some generic use; check devtools collisions.
7. **Keystone** — the stone that holds an arch together; strong "unifying layer" metaphor — *but* somewhat common; trademark-screen carefully.
8. **Waypoint** — *taken* (HashiCorp Waypoint); avoid.
9. **Portway** — portability + way; leans directly into the portability-ledger differentiator; coinable and thesis-perfect.
10. **Meridian** — a reference line spanning the globe; unified-view metaphor. Check collisions (used in finance).

**Group C — Latin / technical (credible, ownable, thesis-aligned):**
11. **Ligo / Ligare** (Latin *ligare*, "to bind/connect") — binding many providers into one contract; short and brandable.
12. **Nexara** (from Latin *nexus*, "connection/binding") — connection layer; note "Nexus" itself is overused (Sonatype Nexus, Nexus-MCP), so use a derived coinage.
13. **Solvo** (Latin *solvere*, "to loosen/free") — freeing you from lock-in; fits the anti-lock-in thesis.
14. **Libero** — *free* (anti-lock-in); prefer over "Libra" (tainted by Meta's currency); screen for soccer/other uses.
15. **Contineo** — "to hold together"; unifying-layer feel.

**Group D — Compound-descriptive (clear but higher collision / capability-box risk):**
16. **OneContract / Contractd** — literal to the API-contract thesis; descriptive names are weaker trademarks and harder to own.
17. **CapPlane** — *capability plane*; on-thesis but uses the tired "plane" suffix.
18. **ProviderOS / OpenProvider** — descriptive; **OpenProvider is a real domain registrar — avoid.**
19. **UnifyOps / Unibase** — descriptive; "Ops"/"base" are saturated.
20. **AnyStack / AnyProvider** — descriptive breadth claim; "AnyStack" likely has collisions — screen.

### 3.4 Top 3 recommendations
1. **Ligo / Ligare (Group C).** Best overall: short, brandable, trademark-friendly, and its etymology ("to bind/connect") directly encodes "one contract binding many providers" without boxing you into any single capability or the tired "plane/ops/cloud" suffixes. Pursue ligo.dev / ligare.dev and the .com.
2. **Portway (Group B).** Uniquely aligned to the single most novel differentiator — the portability ledger. Coinable, ownable, and it survives the expansion from "my stack" to "a product." Screen for collisions; grab .com/.dev.
3. **Provix (Group A).** Safest against collision, professional, evokes provider breadth, and reads as infrastructure without limiting the capability set. Good fallback if 1–2 have trademark issues.

### 3.5 Naming traps specific to this space
- **Sounding like a giant:** avoid anything echoing Cloudflare, Kubernetes ("Kube-"), Terraform, Vercel, HashiCorp product names (Waypoint/Nomad/Consul), or Argo.
- **Capability boxing:** "Forge/Deploy/DNS/Kube/CDN"-flavored names strap you to one tier when the product spans DNS→observability→feature flags. Your name must survive the T1→T4 breadth.
- **The "expand from my stack to a product" transition:** avoid names tied to your personal current stack or a single provider; you're selling provider-agnosticism.
- **Suffix fatigue:** "-ly/-ify/-Ops/-Cloud/-Plane/-Stack/-Deck" instantly read as derivative in this category.
- **TLD longevity:** don't anchor an anti-lock-in, built-to-last brand on .io given the Chagos/ISO risk.

---

## RECOMMENDATIONS (staged)
1. **Position against the read-only incumbents, not the IDPs.** Your wedge is *write-safe normalization + AI legibility + portability* for the solo operator — a space Steampipe (read-only), Backstage/Port (enterprise), and Coolify/Forge (VPS PaaS) all leave open. Lead marketing with the portability ledger; it's the one thing no one else ships.
2. **Ship the normalized MCP/agent surface early and loudly.** The MCP tool-bloat problem is documented and painful *right now* — Cloudflare's own 2-tool, ~1,000-token design (vs. 1M+ tokens naive) is your proof point that normalization is the winning pattern. A normalized (not merely aggregated) infra control surface with linked-write safety and audit is a timely, differentiated wedge. Benchmark yourself on: tool-count presented to the agent, tokens per session, and successful-reconciliation rate.
3. **License as Fair-Source/open-core from day one**; make self-host genuinely free. A proprietary anti-lock-in tool won't be believed. Sentry's FSL-to-$100M-ARR path is the template.
4. **Price hybrid: free self-host → ~$10–20/mo solo cloud → ~$25–40/seat team → custom enterprise, plus prepaid agent-action credits.** Never meter per-resource or per-provider-connection.
5. **Name:** shortlist Ligo/Ligare, Portway, Provix; run USPTO + EUIPO + live-registrar checks; anchor on .com if reachable, launch on .dev/.sh, avoid .io as primary.

### Thresholds that would change these recommendations
- If **Turbot/Steampipe ships write + normalization + a lock-in score**, the read-layer gap closes — pivot harder to the solo/agency UX and agent-safety moat.
- If a **major provider (Cloudflare/Vercel/AWS) ships a cross-provider normalized MCP layer**, the agent wedge narrows — double down on portability/anti-lock-in, which incumbents are structurally disincentivized to build.
- If **.io's ISO status is formally resolved as stable**, it re-opens as a naming option.
- If **agent-action metering proves unpredictable in practice**, fall back to flat seat + generous included credits.

## CAVEATS
- Several pricing figures come from competitor comparison blogs (Scalr, env0, Spacelift writing about rivals) and third-party estimators (Vendr, platformengineeringcost.com); raw price points corroborate across sources but treat competitive framing as directional. Notably, Vendr's claim that Spacelift prices per-resource conflicts with Spacelift's own worker/concurrency model and appears inaccurate.
- IDP per-seat figures (Cortex ~$65, OpsLevel ~$30–35, Port $30K–$250K/yr band) are partly from vendor-commissioned (Forrester TEI) or third-party sources, not always public rate cards.
- The Gartner figure cited is the platform-engineering-teams forecast (80% of large orgs by 2026, up from 45% in 2022), which is the verified Gartner statistic; some vendor blogs paraphrase this as an "IDP adoption" number, which is a looser restatement.
- Resolve AI's raise is confirmed at $125M Series A at a $1B valuation (Lightspeed-led); the "$250M" figure circulating in secondary blogs is unconfirmed and likely erroneous.
- The .io sovereignty situation is unresolved as of the treaty signing (May 2025); no ISO delisting has occurred, and any wind-down would be multi-year — this is a risk flag, not an imminent shutdown.
- Name-collision notes are from general research, not exhaustive trademark clearance; every candidate requires live USPTO/EUIPO and registrar verification before use.
- MCP token-overhead figures (100–500 tokens/tool; 30–60K tokens for 5 servers; Cloudflare's ~1,000 vs. 1M+) come from vendor/engineering analyses (Lunar.dev, MindStudio, AWS, Anthropic-cited, Cloudflare) and are representative estimates or single-vendor measurements, not universal constants.