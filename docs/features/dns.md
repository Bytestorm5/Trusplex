# DNS

DNS is **practically a passthrough**: an extremely established standard, so the job is to display the records for a domain, route automatically to the connection that holds the zone, and pass edits through. Two developer-ergonomics features sit on top: propagation tracking, and a programmatic edit path the rest of the codebase can call.

## Routing

- `engine.dns.listZones` fans out across every active, dns-bound Provider Account and labels each zone with its account — two connections holding the same apex is a normal state, rendered as two rows.
- `engine.dns.findZone(name)` resolves a **natural key** through the §8.6 rules: explicit account always wins; a uniquely-held zone resolves by itself; more than one holder raises `AmbiguousTargetError` listing every candidate. The engine never guesses and never prefers the default — this matters most on the MCP surface, where the error's candidate list is returned to the model so it must name an account.
- Record operations address **URNs** (`trusplex:{accountId}:dns:record:{providerId}`), so ownership is unambiguous by construction and a URN minted for one account can never execute against another (connector-enforced, conformance-tested).

## The write path — `engine.dns.requestEdit`

Everything funnels through one method — dashboard forms, MCP tools, and any future feature that needs a record (issue a cert, verify a domain, point a CNAME):

```ts
const { resource, change } = await engine.dns.requestEdit(auth, projectId, {
  kind: "create",           // | "update" | "delete"
  zone: zoneUrn,            // record: recordUrn for update/delete
  input: { name: "api.example.com", type: "A", content: "203.0.113.9", ttl: 300 },
});
```

Each call: authorizes (`trusplex.dns.write`, or `trusplex.dns.delete` for deletes — destructive, so a Viewer can't), passes the edit through the owning connector, writes an audit event with a structured before/after diff, and opens a **change record**.

## Propagation

A change starts `propagating` with an expected state (`name`/`type`/`content`, or "gone" for deletes). `engine.jobs.tick()` polls DNS-over-HTTPS against multiple public resolvers (Cloudflare + Google by default) and marks the change `confirmed` when **every reachable resolver agrees**, or `timed_out` after ~20 minutes. Observations ("1.1.1.1 sees 203.0.113.9", "8.8.8.8 still answers old value") are kept on the change and shown in the zone view. `engine.dns.getChange(id)` / the `get_dns_change` MCP tool answer "has it landed yet?".

Who calls `tick()` is a deployment choice, not an architecture one (ADR-0008): hosted, any cron hitting `GET /api/heartbeat` (idempotent, token-protected); locally, the optional worker process or a manual curl. Nothing depends on a resident process.

## Wizards — recipes over the write path

Common multi-record jobs ship as wizards (`engine.wizards`, ADR-0012), available wherever `dns` is bound. A wizard **plans** first — which records it would create or update, proposed content beside what the zone answers today, so the preview is the diff — and **applies** by recomputing that plan from the live zone and funnelling every write through `requestEdit`: per-record authorization, audit, and propagation tracking, plus one wizard-level audit event. Planning needs `trusplex.dns.read`; applying needs `trusplex.dns.write`.

The first wizard is **email setup** (`/dns/email`, MCP `plan_email_setup` / `apply_email_setup`): SPF (provider presets plus free-form mechanisms, qualifier chosen explicitly), DKIM (the provider's selector and value, published verbatim), and DMARC (policy, aggregate reporting, percentage) — with a validator that knows `p=none` isn't finished: it warns on multiple SPF records, `p=none` without `rua`, enforcement policies with neither SPF nor DKIM to align against, and a zone with no MX.

## Extensions

Cloudflare's `proxied` flag rides as the declared extension `ext.cloudflare.proxied` (boolean, proprietary) — writable through `input.ext`, rendered as a badge, and reserved as the forcing function for the `edge_proxy` linked-write mechanism in a later slice (spec §7.2). Undeclared extension keys are rejected with `ValidationError`.
