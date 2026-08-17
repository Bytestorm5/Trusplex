# Monitoring

Monitoring answers one question fast: **when something breaks, which layer of the stack is the broken one?** For a given project, the monitoring page shows every service the project depends on and every service the operator chose to watch — each with the freshest status its source reported, an operator-written note, and the recent level transitions.

## Connector status reporting — the fallback

Every connector *may* report the health of the vendor behind a Provider Account (kernel `status.ts`). Reporting has two scopes, and the engine resolves them as a fallback:

1. **Capability-specific** — the object returned by `instance.capability(x)` implements `StatusReporter`. Cloudflare's dns implementation answers from the DNS components of its status page: a Workers incident is not a DNS incident, and a DNS outage reads sharper than the vendor rollup.
2. **General** — the instance's optional `status()`. Cloudflare and GitHub answer from their public status pages; Cloudflare's `domain_registration`, having no component of its own, honestly inherits this.
3. **None** — a connector with nothing to ask (a bare Git remote) stays silent, and the page says `unknown (not reported)`. Silence is never dressed up as `operational` — the same never-fabricate rule the trademark capability set (ADR-0009).

`statusHistory()` is optional at both levels (vendors publish incident lists at best). The levels are a closed set: `operational | degraded | down | unknown`, merged worst-wins for a dependency's rollup.

Each dependency row also shows the **credential state** of the connection (`active` / `auth_failed` / …) beside the vendor's reported status — "their side is down" and "our token died" are different diagnoses.

## Watched services — manual targets, no key, no Connection

Third parties a project leans on *without* a Connection — and the operator's own product — are added by hand. Keyless status consumption is served by the in-house **status watch** service (`packages/services/status-watch`, connector id `trusplex-status`), which per ADR-0009's reverse rule is engine infrastructure, never a Connection:

- **Any Atlassian Statuspage**, by URL — the page's public `/api/v2/summary.json` (falling back to `status.json` for rollup-only pages).
- **Any Downdetector company page**, by slug or page URL — parsed from the public page (there is no API); a site change degrades parsing to `unknown`, never to a guess. Crowd report counts ride as the declared extension `ext.trusplex-status.reports`.

The flow is *find → watch*: a term (URL or slug) fans out to every available `service_status` source, and only targets that actually **answered** come back as candidates — a watch row is never created for something nothing can see. Keyed status vendors (Downdetector Enterprise, hosted status APIs) join later as Connections implementing the same `service_status` capability, and become additional sources in the same picker.

## TLS certificates — derived from DNS, no setup, no key

When a project has `dns` bound, its hostnames are already known — so their certificates are watched without anyone asking (ADR-0012). Every non-wildcard name the project's zones point somewhere (A/AAAA/CNAME/ALIAS/HTTPS records, bounded per project, apex first) gets a row: the certificate the host **actually serves** — expiry, issuer, chain trust — read off a live TLS handshake by the in-house `trusplex-tls` service (`packages/services/tls-watch`, capability `tls_certificate`), which per ADR-0009's reverse rule is engine infrastructure, never a Connection. Keyed certificate-monitoring vendors implement the same capability as Connections later.

Expiry drives the level: expired is `down`, within 30 days or an untrusted chain is `degraded`, a host that will not answer is `unknown` with the error shown — never a fabricated verdict, and the last observed certificate stays on the row because "unreachable" and "expired" are different diagnoses. Hostnames follow their source: a record deleted from the zone removes the row (and its history) on the next discovery pass. Certificates are re-checked at most every 6 hours (discovery re-reads zones on the same cadence); **Check now** forces both.

## Sampling — heartbeat, at-least-once

Status sampling rides `engine.jobs.tick()` (ADR-0008): hosted, the same cron that hits `GET /api/heartbeat`; locally, the optional worker. Each subject is re-asked at most every 5 minutes (TLS hostnames: 6 hours) regardless of tick cadence; a level change appends a **transition** to the subject's bounded history, steady state merely re-confirms `checkedAt` — history is what changed, not noise. A cross-process double-tick re-confirms a fresh snapshot and moves on. The page's **Check now** button forces a sample for the project.

## Permissions, notes, audit

`trusplex.monitoring.read` (Viewer and up) gates the page, search, and check-now; `trusplex.monitoring.write` (Operator and up) gates notes and watch/unwatch. Notes are free-form per dependency, watched service, or tracked TLS hostname — whose account this is, what breaks when it does, who to page. Note edits and watch/unwatch are audited with before/after diffs; background sampling is not an audit event.

The MCP surface exposes the same picture as `get_monitoring`, so an agent's first diagnostic question — "is the provider down, or is it us?" — is one tool call.

## Deliberately deferred

- In-house services (domain search, the watcher itself) do not appear as dependencies — they have no Provider Account to hang a row on. A future slice can surface engine infrastructure health.
- Active probing (HTTP checks of the operator's own endpoints) is the spec's `uptime` capability (T4), not this feature: monitoring reads what sources *report*; uptime *measures*. The `service_status` contract deliberately leaves room for both to coexist. The one deliberate exception is the TLS handshake above — it observes what a host serves, it does not measure whether the host is up.
- Alerting. Snapshots and transitions are stored; nothing pages anyone yet.
