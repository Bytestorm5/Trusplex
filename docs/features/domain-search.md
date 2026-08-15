# Domain search

Search is **mostly in-house functionality**: we generate candidates locally, ask the registries directly, and only lean on connections for what genuinely needs an account — registrar-priced availability and, finally, registration.

## Flow

1. **Candidates** — `@trusplex/service-domain-search` expands the working name (`suggest`): exact matches across the user's TLDs (or a default set), then deterministic variants (`get…`, `try…`, `…hq`, `…labs`, …). Pure function, no network.
2. **Per candidate, in parallel:**
   - **RDAP** (direct ICANN path): the IANA bootstrap (`data.iana.org/rdap/dns.json`) maps the TLD to its registry's RDAP server; `GET /domain/{name}` answers authoritatively — HTTP 404 *is* "not registered". Expiry is read from RDAP events when disclosed.
   - **Web presence**: DNS-over-HTTPS probes (NS + A) — a delegation or resolving host is strong evidence something lives there.
   - **Registrar availability**: every bound `domain_registration` account whose *per-account declaration* supports `availability.check` is asked; the rest are skipped (grayed out in the UI). Cloudflare declares it unsupported — that is honesty, not a gap in the UI.
3. **Trademark screen** (once per query, on the base term): with no configured data source the signal is `unchecked` plus deep links to USPTO/EUIPO/WIPO for human review — never a fabricated `clear`. Point `config.trademarkApiUrl` on the search service's account at a registry-data microservice to automate it.
4. **Verdict merge** (`packages/engine/src/search.ts`): authoritative RDAP wins; a registrar answer is next; DNS presence only ever argues *registered*; conflicts stay `unknown`.

## Registration

"If the user settles on a domain, they choose which connection with registration abilities to register it from." Mechanically: `engine.search.register` **requires an explicit accountId** — registration is exactly the operation where a plausible guess writes into the wrong client's account, so resolution rule §8.6-1 (explicit always wins) is the only rule allowed here. Accounts whose declarations omit `domain.register` are refused with `UnsupportedError`.

## Where the pieces live

| Piece | Package |
|---|---|
| Signal contracts (schemas, verbs, conformance) | `packages/capabilities/domain-search` |
| Trademark screening contract (awaiting first registry connector) | `packages/capabilities/trademark-search` |
| In-house implementation (RDAP, DoH) — engine infrastructure, not a Connection | `packages/services/domain-search` |
| Registrar availability contract | `packages/capabilities/domain-registration` |
| Orchestration + verdict merge + registration | `packages/engine/src/search.ts` |
| UI | `apps/web/app/(app)/search` · MCP tools `search_domains`, `register_domain` |
