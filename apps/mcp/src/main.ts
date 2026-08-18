/**
 * Trusplex MCP server (stdio). A thin shell over the engine — the same
 * rule the web app obeys (spec §9.1). Runs as the `mcp` service principal
 * (operator role); every tool call goes through the same Alfiz gate and
 * audit trail as the dashboard.
 *
 * The ambiguity contract matters most here: an operation that resolves in
 * more than one bound account returns the candidate list as the tool
 * result, so the model must ask or name an account — it can never guess
 * its way into the wrong client's zone (spec §8.6).
 */

import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  AmbiguousTargetError,
  isTrusplexError,
  asAccountId,
} from "@trusplex/kernel";
import {
  createEngine,
  databaseConfigFrom,
  type AuthContext,
  type EmailSetupInput,
} from "@trusplex/engine";

const AUTH: AuthContext = { kind: "service", name: "mcp" };

const text = (value: unknown) => ({
  content: [
    {
      type: "text" as const,
      text: typeof value === "string" ? value : JSON.stringify(value, null, 2),
    },
  ],
});

const failure = (error: unknown) => {
  if (error instanceof AmbiguousTargetError) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            {
              error: "ambiguous_target",
              message: error.message,
              candidates: error.candidates,
              hint: "Retry with accountId set to one of the candidates. Never assume a default.",
            },
            null,
            2,
          ),
        },
      ],
    };
  }
  const payload = isTrusplexError(error)
    ? { error: error.code, message: error.message }
    : { error: "unknown", message: String(error) };
  return {
    isError: true,
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
  };
};

async function main(): Promise<void> {
  const dataDir =
    process.env["TRUSPLEX_DATA_DIR"] ?? join(process.cwd(), "..", "..", "data");
  const engine = await createEngine({
    dataDir,
    database: databaseConfigFrom(process.env["TRUSPLEX_DATABASE_URL"]),
    ...(process.env["TRUSPLEX_MASTER_KEY"]
      ? { masterKeyHex: process.env["TRUSPLEX_MASTER_KEY"] }
      : {}),
  });
  const project = engine.defaultProject();

  const server = new McpServer({ name: "trusplex", version: "0.1.0" });

  server.tool(
    "list_provider_accounts",
    "List connected Provider Accounts (connections) with connector, capabilities, and status.",
    {},
    async () => {
      try {
        await engine.auth.require(AUTH, "trusplex.accounts.read");
        const accounts = engine.accounts.list().map((a) => ({
          accountId: a.id,
          connector: a.connectorId,
          label: a.label,
          capabilities: a.enabledCapabilities,
          status: a.status,
        }));
        return text(accounts);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "get_monitoring",
    "The project's monitoring picture for quick failure diagnosis: every dependency (bound connection) with the vendor's own reported status per capability — capability-specific where the connector reports one, its service-wide report otherwise, honest 'unknown' when it reports nothing — plus manually watched services (status pages, Downdetector), TLS certificates for every hostname the project's DNS points somewhere (expiry, issuer, chain trust), and operator notes.",
    {},
    async () => {
      try {
        const report = await engine.monitoring.projectMonitoring(AUTH, project.id);
        return text({
          dependencies: report.dependencies.map((d) => ({
            accountId: d.accountId,
            connector: d.connectorId,
            label: d.label,
            credentialStatus: d.connectionStatus,
            overall: d.overall,
            capabilities: d.capabilities,
            note: d.note,
            lastCheckedAt: d.lastCheckedAt,
          })),
          watched: report.watched.map((w) => ({
            name: w.monitor.name,
            service: w.monitor.service,
            source: w.sourceLabel,
            status: w.status,
            note: w.note,
          })),
          certificates: report.certificates.map((c) => ({
            hostname: c.host.hostname,
            zone: c.host.zoneName,
            status: c.status,
            daysRemaining: c.daysRemaining,
            notAfter: c.host.certificate?.notAfter ?? null,
            issuer: c.host.certificate?.issuer ?? null,
            chainTrusted: c.host.certificate?.chainTrusted ?? null,
            note: c.note,
          })),
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "search_domains",
    "Search domain name candidates: in-house RDAP availability + web presence + trademark screening, merged with availability checks from every bound registrar connection that supports them.",
    {
      base: z.string().describe("Working name, a DNS label, e.g. 'trusplex'"),
      tlds: z.array(z.string()).default([]).describe("Preferred TLDs; empty = default set"),
      variants: z.boolean().default(true),
      limit: z.number().int().min(1).max(50).default(12),
    },
    async (args) => {
      try {
        const report = await engine.search.search(AUTH, project.id, args);
        return text({
          trademark: report.trademark?.core ?? null,
          trademarkSource: report.trademarkSource,
          trademarkNote: report.trademarkSource
            ? undefined
            : "No trademark_search connection is bound — registry screening unavailable until one is added under Settings → Connections.",
          registrarsWithRegistration: report.registrarsWithRegistration,
          candidates: report.candidates.map((c) => ({
            domain: c.candidate.domain,
            verdict: c.verdict,
            rdap: c.rdap?.core ?? null,
            presence: c.presence?.core ?? null,
            registrar: c.registrar.map((r) => ({
              accountId: r.accountId,
              label: r.label,
              availability: r.availability?.core ?? null,
              supportsRegistration: r.supportsRegistration,
            })),
          })),
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "register_domain",
    "Register a domain through a SPECIFIC registrar connection (accountId is mandatory by design).",
    {
      domain: z.string(),
      accountId: z.string().describe("The Provider Account to register through"),
      years: z.number().int().min(1).max(10).default(1),
    },
    async ({ domain, accountId, years }) => {
      try {
        const result = await engine.search.register(AUTH, project.id, {
          domain,
          accountId: asAccountId(accountId),
          years,
        });
        return text(result.core);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "list_dns_zones",
    "List every DNS zone across all bound connections, labelled by account.",
    {},
    async () => {
      try {
        const zones = await engine.dns.listZones(AUTH, project.id);
        return text(
          zones.map((z) => ({
            zoneUrn: z.zone.urn,
            name: z.zone.core.name,
            status: z.zone.core.status,
            account: z.account,
          })),
        );
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "find_dns_zone",
    "Resolve a zone by apex name. If more than one connection holds the zone, this returns the candidate accounts instead of picking one.",
    {
      zoneName: z.string(),
      accountId: z.string().optional().describe("Disambiguates when several accounts hold the zone"),
    },
    async ({ zoneName, accountId }) => {
      try {
        const zone = await engine.dns.findZone(
          AUTH,
          project.id,
          zoneName,
          accountId ? asAccountId(accountId) : undefined,
        );
        return text({
          zoneUrn: zone.zone.urn,
          name: zone.zone.core.name,
          account: zone.account,
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "list_dns_records",
    "List records in a zone (address the zone by its URN from find_dns_zone / list_dns_zones).",
    { zoneUrn: z.string() },
    async ({ zoneUrn }) => {
      try {
        const records = await engine.dns.listRecords(AUTH, zoneUrn as never);
        return text(
          records.map((r) => ({ urn: r.urn, ...r.core, ext: r.ext })),
        );
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "request_dns_edit",
    "Create, update, or delete a DNS record. Returns the change id; propagation is tracked until public resolvers agree.",
    {
      kind: z.enum(["create", "update", "delete"]),
      zoneUrn: z.string().optional().describe("Required for create"),
      recordUrn: z.string().optional().describe("Required for update/delete"),
      name: z.string().optional(),
      type: z.string().optional(),
      content: z.string().optional(),
      ttl: z.number().int().positive().nullable().optional(),
      priority: z.number().int().nonnegative().nullable().optional(),
    },
    async (args) => {
      try {
        const record = {
          ...(args.name !== undefined ? { name: args.name } : {}),
          ...(args.type !== undefined ? { type: args.type } : {}),
          ...(args.content !== undefined ? { content: args.content } : {}),
          ...(args.ttl !== undefined ? { ttl: args.ttl } : {}),
          ...(args.priority !== undefined ? { priority: args.priority } : {}),
        };
        const edit =
          args.kind === "create"
            ? { kind: "create" as const, zone: args.zoneUrn as never, input: record as never }
            : args.kind === "update"
              ? { kind: "update" as const, record: args.recordUrn as never, patch: record as never }
              : { kind: "delete" as const, record: args.recordUrn as never };
        const result = await engine.dns.requestEdit(AUTH, project.id, edit);
        return text({
          record: result.resource ? { urn: result.resource.urn, ...result.resource.core } : null,
          change: {
            id: result.change.id,
            status: result.change.status,
            expected: result.change.expected,
          },
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  const emailWizardShape = {
    zoneUrn: z.string().describe("The zone, from find_dns_zone / list_dns_zones"),
    spf: z
      .object({
        senders: z.array(
          z.object({
            mechanism: z.enum(["include", "a", "mx", "ip4", "ip6"]),
            value: z.string().optional(),
          }),
        ),
        all: z.enum(["softfail", "fail", "neutral"]).default("softfail"),
      })
      .optional()
      .describe("Who may send: include:/ip4:/ip6:/a/mx mechanisms plus the all qualifier"),
    dkim: z
      .array(z.object({ selector: z.string(), value: z.string() }))
      .optional()
      .describe("Signing keys: the provider's selector and TXT value, verbatim"),
    dmarc: z
      .object({
        policy: z.enum(["none", "quarantine", "reject"]),
        rua: z.string().optional().describe("Aggregate report address"),
        pct: z.number().int().min(0).max(100).optional(),
      })
      .optional(),
    ttl: z.number().int().positive().optional(),
  };
  const emailWizardInput = (args: {
    zoneUrn: string;
    spf?:
      | {
          senders: Array<{
            mechanism: "include" | "a" | "mx" | "ip4" | "ip6";
            value?: string | undefined;
          }>;
          all: "softfail" | "fail" | "neutral";
        }
      | undefined;
    dkim?: Array<{ selector: string; value: string }> | undefined;
    dmarc?:
      | {
          policy: "none" | "quarantine" | "reject";
          rua?: string | undefined;
          pct?: number | undefined;
        }
      | undefined;
    ttl?: number | undefined;
  }): EmailSetupInput => ({
    zone: args.zoneUrn as never,
    ...(args.spf
      ? {
          spf: {
            senders: args.spf.senders.map((sender) => ({
              mechanism: sender.mechanism,
              ...(sender.value !== undefined ? { value: sender.value } : {}),
            })),
            all: args.spf.all,
          },
        }
      : {}),
    ...(args.dkim ? { dkim: args.dkim } : {}),
    ...(args.dmarc
      ? {
          dmarc: {
            policy: args.dmarc.policy,
            ...(args.dmarc.rua !== undefined ? { rua: args.dmarc.rua } : {}),
            ...(args.dmarc.pct !== undefined ? { pct: args.dmarc.pct } : {}),
          },
        }
      : {}),
    ...(args.ttl !== undefined ? { ttl: args.ttl } : {}),
  });

  server.tool(
    "plan_email_setup",
    "Plan SPF/DKIM/DMARC records for a zone WITHOUT writing anything: which TXT records would be created or updated, their exact proposed contents versus what the zone answers today, and honest warnings (multiple SPF records, p=none without reporting, enforcement with nothing to align). Apply with apply_email_setup.",
    emailWizardShape,
    async (args) => {
      try {
        const plan = await engine.wizards.planEmailSetup(
          AUTH,
          project.id,
          emailWizardInput(args),
        );
        return text(plan);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "apply_email_setup",
    "Apply the email wizard: recomputes the plan from the live zone, then writes each non-noop record through the standard DNS edit path — one audited, propagation-tracked change per record. Returns the change ids for get_dns_change.",
    emailWizardShape,
    async (args) => {
      try {
        const result = await engine.wizards.applyEmailSetup(
          AUTH,
          project.id,
          emailWizardInput(args),
        );
        return text({
          zone: result.plan.zone,
          warnings: result.plan.warnings,
          applied: result.applied.map((entry) => ({
            key: entry.step.key,
            recordName: entry.step.recordName,
            action: entry.step.action,
            proposed: entry.step.proposed,
            changeId: entry.change?.id ?? null,
          })),
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "get_dns_change",
    "Check whether a DNS edit has propagated (status: propagating | confirmed | timed_out).",
    { changeId: z.string() },
    async ({ changeId }) => {
      try {
        const change = engine.dns.getChange(changeId);
        return text({
          id: change.id,
          status: change.status,
          attempts: change.attempts,
          observations: change.observations,
          expected: change.expected,
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "list_workloads",
    "List deployed workloads (service_deployment) across every bound connection: name, kind, runtime contract, source, domains, env var KEYS (values elided here — see get_workload), and which connection holds each. Two connections can hold same-named workloads; the URN says which is which.",
    {},
    async () => {
      try {
        const workloads = await engine.deployments.listWorkloads(AUTH, project.id);
        return text(
          workloads.map((entry) => ({
            urn: entry.workload.urn,
            name: entry.workload.core.name,
            kind: entry.workload.core.kind,
            runtimeContract: entry.workload.core.runtimeContract,
            source: entry.workload.core.source,
            domains: entry.workload.core.domains,
            envKeys: entry.workload.core.env.map((v) => v.key),
            connection: entry.account.label,
            accountId: entry.account.id,
          })),
        );
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "get_workload",
    "One workload in full: config, env vars (literal values shown; write-only values and provider refs shown as their kind, never fabricated), releases with the live traffic split, attachments (ext), and the provider's declared profile (release model, scale, regions, accepted sources) that says which verbs will work here.",
    { workloadUrn: z.string() },
    async ({ workloadUrn }) => {
      try {
        const detail = await engine.deployments.workloadDetail(
          AUTH,
          workloadUrn as never,
        );
        return text({
          urn: detail.workload.urn,
          connection: detail.account.label,
          core: detail.workload.core,
          ext: detail.workload.ext,
          releases: detail.releases.map((release) => ({
            urn: release.urn,
            ...release.core,
          })),
          profile: detail.profile,
          notes: detail.declaration.notes ?? [],
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "plan_release",
    "The pre-apply diff for pointing a workload's traffic at a release (promotion and rollback are both this) WITHOUT writing anything: what moves, hard blockers (apply will refuse), whether the write is IRREVERSIBLE and why, and side effects on future deploys. Always call this before apply_release and show the user any irreversible reasons.",
    { workloadUrn: z.string(), releaseUrn: z.string() },
    async ({ workloadUrn, releaseUrn }) => {
      try {
        const plan = await engine.deployments.planRelease(
          AUTH,
          workloadUrn as never,
          releaseUrn as never,
        );
        return text(plan);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "apply_release",
    "Point a workload's traffic at a release (100%). Recomputes the plan, refuses when blocked, audits the traffic move with any irreversibility reasons. Plan first with plan_release — an irreversible apply cannot be undone.",
    { workloadUrn: z.string(), releaseUrn: z.string() },
    async ({ workloadUrn, releaseUrn }) => {
      try {
        const applied = await engine.deployments.applyRelease(
          AUTH,
          project.id,
          workloadUrn as never,
          releaseUrn as never,
        );
        return text({
          applied: applied.plan.targetLabel,
          kind: applied.plan.kind,
          irreversible: applied.plan.irreversible,
          irreversibleReasons: applied.plan.irreversibleReasons,
          sideEffects: applied.plan.sideEffects,
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "set_env_var",
    "Set or remove ONE plaintext env var on a workload. Preserves every other value byte-for-byte, including secrets and provider references; keys whose value cannot be read back are refused — those are set in the provider dashboard. If the result says deployed=false the change is saved but NOT serving yet (the provider needs a separate deploy) — tell the user.",
    {
      workloadUrn: z.string(),
      key: z.string(),
      value: z.string().optional().describe("Omit to remove the key instead."),
    },
    async ({ workloadUrn, key, value }) => {
      try {
        const outcome = await engine.deployments.setEnvVars(
          AUTH,
          project.id,
          workloadUrn as never,
          [
            value === undefined
              ? { op: "remove", key }
              : { op: "set", key, value: { kind: "literal", value } },
          ],
        );
        return text({
          deployed: outcome.deployed,
          env: outcome.workload.core.env,
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[mcp] trusplex server ready on stdio");
}

main().catch((error) => {
  console.error("[mcp] fatal", error);
  process.exit(1);
});
