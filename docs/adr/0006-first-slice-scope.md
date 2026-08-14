# ADR-0006 — First-slice scope: two features, one vendor connector

**Status:** accepted · **Date:** 2026-08-14

## Context

Spec §12 prescribes a first slice with two DNS connectors (Cloudflare + Porkbun), `edge_proxy`, and `service-uptime`. The direction for this pass narrowed it: the goal is precedent and structure, with **domain search** and **DNS** as the two features and **Cloudflare** as the only vendor connector. The two features were chosen because they are similar-looking but structurally opposite problems: search is mostly in-house orchestration; DNS is a passthrough over an established standard.

## Decision

- Implemented: `dns`, `domain_registration`, and `domain_search` capabilities; the Cloudflare connector (dns fully; registration honestly partial — Cloudflare Registrar takes no new registrations by API and its declaration says so); the in-house `service-domain-search`.
- The in-house search service stands in for `service-uptime` as the validator of the spec's load-bearing claim: a T4 service registers through the same factory contract as a vendor connector, and the registry cannot tell the difference (spec §3, §12).
- Multi-account is **in scope**, not deferred: the §12 acceptance case (two accounts of one vendor, both bound, both holding a zone for the same apex) is an automated test (`packages/engine/test/dns.test.ts`, `packages/connectors/cloudflare/test/multi-instance.test.ts`).
- Deferred, in order of expected arrival: Porkbun (the second-connector honesty test for `dns` + `domain_registration`), `edge_proxy` + the linked-write mechanism (Cloudflare's `proxied` flag is already modelled as a declared extension and the manifest reserves `linkedWrites`), `service-uptime`, Changesets/publishing.

## Consequences

Single-connector abstractions are a known lie (spec §12); the conformance suites and the fake-vendor engine tests keep the contracts honest until Porkbun lands, but the second connector remains the real test and should come early.
