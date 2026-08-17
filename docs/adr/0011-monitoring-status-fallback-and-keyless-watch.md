# ADR-0011 — Monitoring: the status fallback contract, and keyless status sources are in-house

**Status:** accepted · **Date:** 2026-08-17

## Every connector may report status; the engine resolves a fallback

The kernel gains a status contract (`packages/kernel/src/status.ts`): a closed level set (`operational | degraded | down | unknown`), a `StatusReport`/`StatusHistoryEntry` shape, and a `StatusReporter` interface. It is optional at every level, and scoped twice:

- **General** — `ConnectorInstance.status?()`: what the vendor says about itself as a whole. Cloudflare and GitHub answer from their public status pages.
- **Capability-specific** — the object `instance.capability(x)` returns may implement `StatusReporter`: what the vendor says about *that slice*. Cloudflare's dns answers from the DNS components of its status page.

The engine resolves **capability-specific → general → none**, records the outcome per subject, and labels the source on the page (`dns: operational` vs `domain_registration: degraded (service-wide)`). The fallback lives in the engine, not in connectors — a connector only ever answers for itself, at whichever scopes it honestly can. Silence resolves to `unknown`, displayed as "not reported"; the never-fabricate rule from ADR-0009 applies to health verdicts exactly as it applies to trademark screens.

`unknown` is deliberately a first-class level, and it is *not* `operational`: a vendor that could not be asked and a vendor that answered "fine" are different facts, and conflating them is how a monitoring page lies during the exact incident it exists for.

The reported status is displayed **beside** the connection's credential state (`active` / `auth_failed` / …), never merged with it. "Their side is down" and "our token died" are different diagnoses, and the page's whole job is telling them apart.

## `service_status` is a capability; watching is explicit

Answering for *other* services — third parties a project leans on, or the operator's own product — is a capability, `service_status` (`packages/capabilities/service-status`): `searchServices(term)` resolves a free-form term into candidates the source actually answered for, `currentStatus(service)` re-asks one of them. The contract's teeth: a returned candidate is a promise that `currentStatus` works on it, and the engine re-verifies before persisting a watch — a watch row is never created for a target nothing can see.

Watched services are added by hand on the monitoring page, per project. When several sources could watch the same thing, the operator picks one explicitly — the §8.6 no-guessing rule, applied to monitoring.

## Keyless status sources are in-house — the reverse rule, applied

Atlassian Statuspage pages serve public JSON under their own domain; Downdetector company pages are public HTML. **No key → not a Connection** (ADR-0009's reverse rule), so keyless status consumption ships as the in-house `trusplex-status` service (`packages/services/status-watch`, `credentialKinds: ["none"]`): instantiated at boot, invisible in the Connections UI, always available as a watch source. Downdetector parsing is scrape-shaped and says so in its declaration notes; a site change degrades answers to `unknown`, never to a guess.

Keyed status vendors — Downdetector Enterprise, hosted status APIs — are Connections when they arrive, implementing the same capability, and simply appear as additional sources in the same picker. The registry cannot tell the difference; neither can the page.

## Sampling rides the heartbeat

No new loop. Status sampling is part of `engine.jobs.tick()` (ADR-0008), interval-guarded per subject (5 minutes) so tick cadence never multiplies vendor traffic, and at-least-once safe: a duplicate run re-confirms a fresh snapshot and moves on. Snapshots append only on **level/summary transitions** (bounded per subject); steady state bumps `checkedAt` in place — history stays "what changed, when" rather than a sample log.

## Consequences

- Two new permissions (`trusplex.monitoring.read`, write) in the Alfiz catalog; Viewer reads, Operator writes. Notes and watch/unwatch are audited with diffs; background sampling is not an audit event.
- `TickResult` gains `statusChecks`, surfaced by `/api/heartbeat` and the worker log line.
- The spec's `uptime` (T4, active probing from an external runner) remains open and distinct: monitoring **reads what sources report**; uptime **measures**. When uptime lands it will be another `service_status`-adjacent capability with its own contract, not a stretching of this one.
- No new store machinery: snapshots, watches, and notes are three document tables behind the `StateStore` seam, on every backend.
