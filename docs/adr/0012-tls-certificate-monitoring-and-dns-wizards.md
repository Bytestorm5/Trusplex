# ADR-0012 — TLS certificates derive from DNS; wizards are recipes over the DNS write path

**Status:** accepted · **Date:** 2026-08-17

## Observing a certificate is a capability; the handshake watcher is in-house

Reading the certificate a hostname actually serves is a TLS handshake and
no key — so, per ADR-0009's reverse rule, the observer ships as the
in-house `trusplex-tls` service (`packages/services/tls-watch`,
`credentialKinds: ["none"]`): instantiated at boot, invisible in the
Connections UI, available the moment there is anything to check. Per
ADR-0011's closing note, the contract is its own capability rather than a
stretching of `service_status`: `tls_certificate`
(`packages/capabilities/tls-certificate`) has one verb —
`checkCertificate(host)` — returning the served certificate's subject,
issuer, validity window, and chain-trust verdict. A keyed
certificate-monitoring vendor implements the same contract as a Connection
later; the registry cannot tell the difference.

Honesty rules carry over unchanged: a host that will not complete a
handshake **throws** — an observation is never fabricated — and
`chainTrusted` is `null` when a source cannot verify trust, never a
guessed `true`. The handshake itself cannot ride the injected `fetch`
(it is a socket-level fact), so the dial sits behind a probe seam inside
the service; tests substitute recorded answers, the nightly dials real
sockets.

## Which hostnames? Derived from DNS, like dependencies from bindings

The monitoring page's dependencies are not configured, they are *derived*
from the project's bindings. TLS hostnames follow the same logic one level
down: when a project has `dns` bound, every non-wildcard name its zones
point somewhere (A/AAAA/CNAME/ALIAS/HTTPS records) is expected to serve
TLS, and is watched without anyone asking — that is the point of a control
plane that already knows the zone. A hostname that leaves DNS leaves the
list, taking its history with it; an account that cannot be read keeps its
previously discovered hostnames, because unreachable is not gone. The list
is bounded per project (apex and short names first) so a machine-generated
zone cannot drown the page.

The verdict maps expiry onto the closed level set: expired → `down`,
expiring within 30 days or an untrusted chain → `degraded`, otherwise
`operational`; a failed check is `unknown` with the error beside it — the
last observed certificate stays on the row, because "unreachable" and
"expired" are different diagnoses. Sampling rides `engine.jobs.tick()`
(ADR-0008) with a six-hour per-host guard (certificates change rarely;
discovery re-reads zones on the same cadence); **Check now** forces both.
`TickResult` gains `tlsChecks`. Permissions and notes reuse
`trusplex.monitoring.*`; background sampling is not an audit event.

## Wizards: recipes over `requestEdit`, never a second write path

Common multi-record jobs (the first: email — SPF, DKIM, DMARC) ship as
**wizards** on the engine (`engine.wizards`), gated on a dns binding. A
wizard is two halves and no third:

- **`plan`** reads the zone and returns exactly which records it would
  create or update — proposed content beside current content, so the
  preview *is* the diff — plus warnings for the traps (multiple SPF
  records, `p=none` with no reporting address, enforcement with nothing to
  align, a zone with no MX). Planning is a pure read under
  `trusplex.dns.read`.
- **`apply`** recomputes the plan from the live zone (a stale preview must
  not decide writes) and passes every non-noop step through
  `engine.dns.requestEdit` — so each record gets the standard
  authorization (`trusplex.dns.write`), audit diff, and propagation
  tracking, and one wizard-level audit event
  (`dns.wizard.email_setup`) ties the batch together.

No new permissions, no new store tables, no connector knowledge in the
wizard: it emits standard TXT records and the bound connector neither
knows nor cares that a wizard wrote them.

## Consequences

- Two new packages (`@trusplex/capability-tls-certificate`,
  `@trusplex/service-tls-watch`) follow the service-status pattern
  exactly, conformance suite included; the engine collects in-house
  `tls_certificate` implementations at boot beside the status watchers.
- Monitoring's report gains a `certificates` section (per-hostname row,
  expiry countdown, transition history, notes at `tls:<id>`); two new
  store tables (`tls_hosts`, `tls_discovery`) behind the `StateStore`
  seam.
- The MCP surface gains `plan_email_setup` / `apply_email_setup`, and
  `get_monitoring` now answers "is anything about to expire?" in the same
  call as "is the provider down?".
- The spec's `uptime` (T4 active probing of the operator's own endpoints,
  HTTP-level) **remains open**: this slice observes certificates, it does
  not measure availability. When uptime lands it will be its own
  capability with its own contract, as ADR-0011 already said.
