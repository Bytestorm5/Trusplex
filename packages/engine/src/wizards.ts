/**
 * DNS wizards: multi-record recipes for the jobs people actually bring to
 * a zone. A wizard has two halves and no third: `plan` reads the zone and
 * says exactly which records it would create or update (pure read, safe to
 * show anyone who can read DNS), and `apply` recomputes that plan and
 * funnels every write through `engine.dns.requestEdit` — so each record
 * gets the standard authorization, audit diff, and propagation tracking,
 * and the wizard itself has no private write path to misuse.
 *
 * First recipe: email_setup — SPF, DKIM, and DMARC as TXT records, with a
 * validator that knows `p=none` isn't finished.
 */

import {
  type AccountId,
  type Capability,
  NotFoundError,
  type ProjectId,
  type ResourceUrn,
  ValidationError,
} from "@trusplex/kernel";
import { DNS, type DnsRecordCore } from "@trusplex/capability-dns";
import type { Resource } from "@trusplex/kernel";
import type { DnsService, DnsChangeRow } from "./dns.js";
import type { AccountService } from "./accounts.js";
import type { BindingService } from "./bindings.js";
import type { AuditLog } from "./audit.js";
import { type AuthContext, type Authorizer, actorOf } from "./types.js";

export const EMAIL_SETUP = "email_setup" as const;

export interface DnsWizardInfo {
  id: string;
  title: string;
  description: string;
}

export const DNS_WIZARDS: readonly DnsWizardInfo[] = [
  {
    id: EMAIL_SETUP,
    title: "Email setup",
    description:
      "SPF, DKIM, and DMARC for a zone — declare who may send, publish the signing key, and tell receivers what to do when neither checks out.",
  },
];

const DEFAULT_TTL = 3600;

// ── email_setup input ────────────────────────────────────────────────

export type SpfQualifier = "softfail" | "fail" | "neutral";

export interface SpfSender {
  mechanism: "include" | "a" | "mx" | "ip4" | "ip6";
  /** Domain for include (required) and a/mx (optional); address for ip4/ip6. */
  value?: string;
}

export interface EmailSetupInput {
  zone: ResourceUrn;
  spf?: { senders: SpfSender[]; all: SpfQualifier };
  dkim?: Array<{ selector: string; value: string }>;
  dmarc?: { policy: "none" | "quarantine" | "reject"; rua?: string; pct?: number };
  ttl?: number;
}

// ── plan shape ───────────────────────────────────────────────────────

export interface EmailSetupStep {
  /** `spf`, `dkim:<selector>`, or `dmarc`. */
  key: string;
  title: string;
  recordName: string;
  recordType: "TXT";
  /** What the zone answers today; null when the record does not exist. */
  current: string | null;
  proposed: string;
  action: "create" | "update" | "noop";
  /** URN of the record an update would touch; null for creates. */
  record: ResourceUrn | null;
}

export interface EmailSetupPlan {
  wizard: typeof EMAIL_SETUP;
  zone: {
    urn: ResourceUrn;
    name: string;
    accountId: AccountId;
    accountLabel: string;
    connectorId: string;
  };
  steps: EmailSetupStep[];
  warnings: string[];
}

export interface EmailSetupApplied {
  step: EmailSetupStep;
  /** The propagation-tracked change; null when the step was a noop. */
  change: DnsChangeRow | null;
}

export interface EmailSetupResult {
  plan: EmailSetupPlan;
  applied: EmailSetupApplied[];
}

// ── the service ──────────────────────────────────────────────────────

export class WizardService {
  private readonly dns: DnsService;
  private readonly accounts: AccountService;
  private readonly bindings: BindingService;
  private readonly audit: AuditLog;
  private readonly authorizer: Authorizer;

  constructor(options: {
    dns: DnsService;
    accounts: AccountService;
    bindings: BindingService;
    audit: AuditLog;
    authorizer: Authorizer;
  }) {
    this.dns = options.dns;
    this.accounts = options.accounts;
    this.bindings = options.bindings;
    this.audit = options.audit;
    this.authorizer = options.authorizer;
  }

  /** The catalog, with availability: wizards exist only where dns is bound. */
  async list(
    auth: AuthContext,
    projectId: ProjectId,
  ): Promise<Array<DnsWizardInfo & { available: boolean }>> {
    await this.authorizer.require(
      auth,
      "trusplex.dns.read",
      `trusplex.project:${projectId}`,
    );
    const available = this.dnsBound(projectId);
    return DNS_WIZARDS.map((wizard) => ({ ...wizard, available }));
  }

  /**
   * Compute the record changes email_setup would make — reads the zone,
   * writes nothing. The plan names every record with its current and
   * proposed content, so the preview IS the diff.
   */
  async planEmailSetup(
    auth: AuthContext,
    projectId: ProjectId,
    input: EmailSetupInput,
  ): Promise<EmailSetupPlan> {
    await this.authorizer.require(
      auth,
      "trusplex.dns.read",
      `trusplex.project:${projectId}`,
    );
    return this.computeEmailPlan(auth, projectId, input);
  }

  /**
   * Recompute the plan from the live zone (a stale preview must not decide
   * writes), then pass every non-noop step through `dns.requestEdit` — one
   * audit event and one propagation-tracked change per record, plus a
   * wizard-level audit event tying them together.
   */
  async applyEmailSetup(
    auth: AuthContext,
    projectId: ProjectId,
    input: EmailSetupInput,
  ): Promise<EmailSetupResult> {
    await this.authorizer.require(
      auth,
      "trusplex.dns.write",
      `trusplex.project:${projectId}`,
    );
    const plan = await this.computeEmailPlan(auth, projectId, input);

    const applied: EmailSetupApplied[] = [];
    for (const step of plan.steps) {
      if (step.action === "noop") {
        applied.push({ step, change: null });
        continue;
      }
      const { change } = await this.dns.requestEdit(
        auth,
        projectId,
        step.action === "create"
          ? {
              kind: "create",
              zone: plan.zone.urn,
              input: {
                name: step.recordName,
                type: "TXT",
                content: step.proposed,
                ttl: input.ttl ?? DEFAULT_TTL,
              },
            }
          : {
              kind: "update",
              record: step.record!,
              patch: { content: step.proposed },
            },
      );
      applied.push({ step, change });
    }

    await this.audit.append({
      actor: actorOf(auth),
      action: "dns.wizard.email_setup",
      accountId: plan.zone.accountId,
      connectorId: this.accounts.get(plan.zone.accountId).connectorId,
      capability: DNS as Capability,
      urn: plan.zone.urn,
      diff: {
        before: Object.fromEntries(
          plan.steps.map((step) => [step.key, step.current]),
        ),
        after: Object.fromEntries(
          plan.steps.map((step) => [step.key, step.proposed]),
        ),
      },
      linkedWrites: [],
      note: plan.zone.name,
    });

    return { plan, applied };
  }

  // ── plan computation ───────────────────────────────────────────────

  private async computeEmailPlan(
    auth: AuthContext,
    projectId: ProjectId,
    input: EmailSetupInput,
  ): Promise<EmailSetupPlan> {
    if (!input.spf && (!input.dkim || input.dkim.length === 0) && !input.dmarc) {
      throw new ValidationError(
        "The email wizard needs at least one of SPF, DKIM, or DMARC.",
      );
    }
    if (
      input.ttl !== undefined &&
      (!Number.isInteger(input.ttl) || input.ttl < 1)
    ) {
      throw new ValidationError(`Not a TTL: ${JSON.stringify(input.ttl)}`);
    }

    // The zone arrives as a URN picked from listZones, so ownership is
    // explicit by construction (spec §8.6 step 2) — resolve it back to its
    // account and apex through the project's bound accounts.
    const zones = await this.dns.listZones(auth, projectId);
    const zone = zones.find((entry) => entry.zone.urn === input.zone);
    if (!zone) {
      throw new NotFoundError(
        `No dns-bound account of project ${projectId} holds zone ${input.zone}`,
      );
    }
    const apex = zone.zone.core.name;
    const records = await this.dns.listRecords(auth, input.zone);

    const warnings: string[] = [];
    const steps: EmailSetupStep[] = [];

    if (input.spf) {
      steps.push(this.spfStep(apex, records, input.spf, warnings));
    }
    for (const entry of input.dkim ?? []) {
      steps.push(this.dkimStep(apex, records, entry, warnings));
    }
    if (input.dmarc) {
      steps.push(this.dmarcStep(apex, records, input.dmarc, input, warnings));
    }

    const hasMx = records.some(
      (record) => record.core.type === "MX" && sameName(record.core.name, apex),
    );
    if (!hasMx) {
      warnings.push(
        `${apex} has no MX records. These records authenticate outbound mail — receiving still needs MX.`,
      );
    }

    return {
      wizard: EMAIL_SETUP,
      zone: {
        urn: zone.zone.urn,
        name: apex,
        accountId: zone.account.id,
        accountLabel: zone.account.label,
        connectorId: zone.account.connectorId,
      },
      steps,
      warnings,
    };
  }

  private spfStep(
    apex: string,
    records: Resource<DnsRecordCore>[],
    spf: NonNullable<EmailSetupInput["spf"]>,
    warnings: string[],
  ): EmailSetupStep {
    const proposed = buildSpf(spf);
    const existing = records.filter(
      (record) =>
        record.core.type === "TXT" &&
        sameName(record.core.name, apex) &&
        unquote(record.core.content).toLowerCase().startsWith("v=spf1"),
    );
    if (existing.length > 1) {
      warnings.push(
        `${apex} has ${existing.length} SPF records; RFC 7208 allows exactly one. The wizard updates the first — delete the others.`,
      );
    }
    if (proposed.length > 255) {
      warnings.push(
        "The SPF record exceeds 255 characters; the provider will split it into multiple TXT strings.",
      );
    }
    if (spf.senders.length === 0 && spf.all === "fail") {
      warnings.push(
        "SPF with no senders and -all rejects every source — only correct for a domain that never sends mail.",
      );
    }
    return this.stepFor("spf", "SPF", apex, existing[0] ?? null, proposed);
  }

  private dkimStep(
    apex: string,
    records: Resource<DnsRecordCore>[],
    entry: { selector: string; value: string },
    warnings: string[],
  ): EmailSetupStep {
    const selector = entry.selector.trim().toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?$/.test(selector)) {
      throw new ValidationError(
        `Not a DKIM selector: ${JSON.stringify(entry.selector)}`,
      );
    }
    const value = unquote(entry.value);
    if (value === "") {
      throw new ValidationError(
        `DKIM selector ${selector} has no record value — paste the provider's TXT content.`,
      );
    }
    if (!/(?:^|;)\s*p=/.test(value)) {
      warnings.push(
        `The DKIM value for selector ${selector} has no p= tag — paste the provider's record verbatim.`,
      );
    }
    const name = `${selector}._domainkey.${apex}`;
    const existing = records.filter(
      (record) => record.core.type === "TXT" && sameName(record.core.name, name),
    );
    return this.stepFor(
      `dkim:${selector}`,
      `DKIM (${selector})`,
      name,
      existing[0] ?? null,
      value,
    );
  }

  private dmarcStep(
    apex: string,
    records: Resource<DnsRecordCore>[],
    dmarc: NonNullable<EmailSetupInput["dmarc"]>,
    input: EmailSetupInput,
    warnings: string[],
  ): EmailSetupStep {
    const proposed = buildDmarc(dmarc);
    const name = `_dmarc.${apex}`;
    const at = records.filter(
      (record) => record.core.type === "TXT" && sameName(record.core.name, name),
    );
    const existing = at.filter((record) =>
      unquote(record.core.content).toLowerCase().startsWith("v=dmarc1"),
    );
    if (at.length > existing.length) {
      warnings.push(
        `${name} carries TXT records that are not DMARC policies — receivers may reject the lookup until they are removed.`,
      );
    }
    const hasSpf =
      input.spf !== undefined ||
      records.some(
        (record) =>
          record.core.type === "TXT" &&
          sameName(record.core.name, apex) &&
          unquote(record.core.content).toLowerCase().startsWith("v=spf1"),
      );
    const hasDkim =
      (input.dkim?.length ?? 0) > 0 ||
      records.some(
        (record) =>
          record.core.type === "TXT" &&
          record.core.name.toLowerCase().includes("._domainkey."),
      );
    if (dmarc.policy !== "none" && !hasSpf && !hasDkim) {
      warnings.push(
        `p=${dmarc.policy} enforces alignment with SPF or DKIM, and this zone has neither — receivers would quarantine or reject everything.`,
      );
    }
    if (dmarc.policy === "none" && !dmarc.rua) {
      warnings.push(
        "p=none without rua reports nothing to no one — add a reporting address, or this record only says you exist.",
      );
    }
    return this.stepFor("dmarc", "DMARC", name, existing[0] ?? null, proposed);
  }

  private stepFor(
    key: string,
    title: string,
    recordName: string,
    existing: Resource<DnsRecordCore> | null,
    proposed: string,
  ): EmailSetupStep {
    const current = existing ? unquote(existing.core.content) : null;
    return {
      key,
      title,
      recordName,
      recordType: "TXT",
      current,
      proposed,
      action: current === null ? "create" : current === proposed ? "noop" : "update",
      record: existing?.urn ?? null,
    };
  }

  private dnsBound(projectId: ProjectId): boolean {
    const bound = new Set(
      this.bindings
        .bindingsFor(projectId)
        .filter((binding) => binding.capability === DNS)
        .map((binding) => binding.accountId),
    );
    return this.accounts
      .list()
      .some(
        (account) =>
          bound.has(account.id) &&
          account.status === "active" &&
          account.enabledCapabilities.includes(DNS),
      );
  }
}

// ── record-content builders ──────────────────────────────────────────

const SPF_ALL: Record<SpfQualifier, string> = {
  softfail: "~all",
  fail: "-all",
  neutral: "?all",
};

const DOMAIN_PATTERN =
  /^(?:[a-zA-Z0-9_](?:[a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?\.)+[a-zA-Z]{2,}$/;
const IP4_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}(?:\/(?:\d|[12]\d|3[0-2]))?$/;
const IP6_PATTERN = /^[0-9a-fA-F:]{2,45}(?:\/(?:\d{1,2}|1[01]\d|12[0-8]))?$/;

function buildSpf(spf: NonNullable<EmailSetupInput["spf"]>): string {
  const parts = spf.senders.map((sender) => {
    const value = sender.value?.trim() ?? "";
    switch (sender.mechanism) {
      case "include":
        if (!DOMAIN_PATTERN.test(value)) {
          throw new ValidationError(
            `Not a domain for spf include: ${JSON.stringify(sender.value)}`,
          );
        }
        return `include:${value.toLowerCase()}`;
      case "a":
      case "mx":
        if (value === "") return sender.mechanism;
        if (!DOMAIN_PATTERN.test(value)) {
          throw new ValidationError(
            `Not a domain for spf ${sender.mechanism}: ${JSON.stringify(sender.value)}`,
          );
        }
        return `${sender.mechanism}:${value.toLowerCase()}`;
      case "ip4":
        if (!IP4_PATTERN.test(value)) {
          throw new ValidationError(
            `Not an IPv4 address for spf ip4: ${JSON.stringify(sender.value)}`,
          );
        }
        return `ip4:${value}`;
      case "ip6":
        if (!value.includes(":") || !IP6_PATTERN.test(value)) {
          throw new ValidationError(
            `Not an IPv6 address for spf ip6: ${JSON.stringify(sender.value)}`,
          );
        }
        return `ip6:${value.toLowerCase()}`;
      default:
        throw new ValidationError(
          `Not an spf mechanism: ${JSON.stringify(sender.mechanism)}`,
        );
    }
  });
  return ["v=spf1", ...parts, SPF_ALL[spf.all]].join(" ");
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function buildDmarc(dmarc: NonNullable<EmailSetupInput["dmarc"]>): string {
  if (!["none", "quarantine", "reject"].includes(dmarc.policy)) {
    throw new ValidationError(
      `Not a DMARC policy: ${JSON.stringify(dmarc.policy)}`,
    );
  }
  const parts = [`v=DMARC1; p=${dmarc.policy}`];
  if (dmarc.rua !== undefined && dmarc.rua !== "") {
    if (!EMAIL_PATTERN.test(dmarc.rua)) {
      throw new ValidationError(
        `Not a reporting address for rua: ${JSON.stringify(dmarc.rua)}`,
      );
    }
    parts.push(`rua=mailto:${dmarc.rua}`);
  }
  if (dmarc.pct !== undefined) {
    if (!Number.isInteger(dmarc.pct) || dmarc.pct < 0 || dmarc.pct > 100) {
      throw new ValidationError(`Not a percentage: ${JSON.stringify(dmarc.pct)}`);
    }
    if (dmarc.pct !== 100) parts.push(`pct=${dmarc.pct}`);
  }
  return parts.join("; ");
}

// ── content helpers ──────────────────────────────────────────────────

/** Providers store TXT unquoted; resolvers quote and split — compare the words. */
const unquote = (value: string): string =>
  value.trim().replace(/^"|"$/g, "").replace(/"\s+"/g, "");

const sameName = (a: string, b: string): boolean =>
  a.replace(/\.$/, "").toLowerCase() === b.replace(/\.$/, "").toLowerCase();
