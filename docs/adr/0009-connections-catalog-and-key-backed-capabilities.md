# ADR-0009 — Connections catalog, capability selection, and the key rule

**Status:** accepted · **Date:** 2026-08-14

## The key rule

**If something needs an API key, it is a capital-C Connection — and the capability catalog keeps up, not the other way around.** The first casualty was trademark screening: the in-house search service was dressing up keyless link-outs as a "trademark signal" while the real registers (USPTO TSDR, EUIPO, WIPO) all sit behind API keys. That is Connection-shaped work wearing a service costume.

Resolution: `trademark_search` is now a capability in its own right (`packages/capabilities/trademark-search`, with schemas, verbs, declaration features, and a conformance suite waiting for the first registry connector). The `domain_search` capability lost its trademark verb; the search report carries `trademark: null` plus the missing-capability hint when no Connection is bound, and the UI says "no connection" with a link into the catalog filtered to `trademark_search` — plus keyless manual-review links, which genuinely need no Connection. Fabricated verdicts are gone by construction.

## The reverse rule

The principle cuts both ways: **needs no key → not a Connection.** In-house services (`credentialKinds: ["none"]`) are engine infrastructure — createEngine instantiates one instance per in-house connector at boot, no Provider Account row exists, nothing appears in the Connections UI, and `accounts.add` refuses them outright. The connector factory contract, lint rules, and conformance suites still apply unchanged (spec §3's extraction claim is about code shape, not about the account model); what died is only the clutter of a "connection" nobody can configure. Deployments that predate this rule have their stale in-house rows retired automatically on boot.

## The Connections surface

Managing existing connections and establishing new ones are different tasks, so they are different tabs:

- **Connected** — every Provider Account with its operator-set name, free-form description, and the capabilities it is *serving* (a user choice, always ⊆ the connector's manifest: a connection may be able to do things the operator does not want it doing inside Trusplex; unticked capabilities are ignored even if the credential allows them, and bindings follow the selection).
- **New connection** — a card grid of services, driven by installed connector manifests (`manifest.catalog`), filterable by capability and searchable by name. Planned-but-unshipped services render greyed and unlinked; the live grid never advertises wishes.

Establishing and editing share one page (`/settings/connections/setup`) because they are the same activity at different times: pick capabilities → obtain a credential → name and save. Deleting shows a diff-style dialog and removes bindings and the encrypted credential.

## Smart credential setup

`ConnectorManifest.credentialSetup.createCredentialUrl(capabilities)` builds a deep link into the vendor's credential-creation UI **pre-scoped for the selected capabilities**, where the vendor supports it — Cloudflare's dashboard accepts `permissionGroupKeys`/`name` querystrings, so selecting `dns` yields a token page arriving with Zone Read + DNS Edit already ticked. Re-scoping an existing credential uses the same link followed by rotation (which keeps the §8.4 fingerprint-swap gate). The return value says `prefilled: true|false` and carries honest notes for what the vendor cannot prefill (Cloudflare has no documented key for Registrar permissions); the UI never promises more than the manifest can build, and a vendor with no such affordance degrades to plain instructions.

## Consequences

- The catalog and the setup wizard are entirely manifest-driven: a new connector ships its card, its instructions, and its deep-link builder in one file, and the UI needs zero changes.
- `trademark_search` currently has zero implementations — deliberately. The contract and conformance suite exist so USPTO/EUIPO/WIPO connectors land against a waiting spec (they are the greyed cards in the catalog).
- Sidebar navigation now uses Lucide icons (15px/1.5px per the design system) and Audit lives under Settings.
