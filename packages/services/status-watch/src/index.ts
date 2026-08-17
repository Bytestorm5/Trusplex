/**
 * The in-house service_status source, packaged as a connector factory
 * (spec §3): the registry cannot tell this from a keyed vendor connector,
 * and that indistinguishability is the point. It needs no key — public
 * status pages and public Downdetector pages — so per ADR-0009's reverse
 * rule it is engine infrastructure, never a Connection.
 */

import {
  type CapabilityDeclaration,
  type Capability,
  type Connector,
  type ConnectorInstance,
  type ConnectorManifest,
  type InstanceContext,
  type Resource,
  UnsupportedError,
  asConnectorId,
  makeUrn,
} from "@trusplex/kernel";
import {
  SERVICE_STATUS,
  SERVICE_STATUS_FEATURES,
  SERVICE_STATUS_RESOURCE,
  type MonitoredServiceCore,
  type ServiceStatusCapability,
  type ServiceStatusCore,
} from "@trusplex/capability-service-status";
import {
  candidateTargetsOf,
  parseServiceId,
  serviceIdOf,
  type WatchTarget,
} from "./targets.js";
import { readStatuspage } from "./statuspage.js";
import {
  DOWNDETECTOR_DEFAULT_BASE,
  downdetectorPageUrl,
  readDowndetector,
} from "./downdetector.js";

export const REPORTS_EXT_KEY = "ext.trusplex-status.reports";

export const statusWatchManifest: ConnectorManifest = {
  id: asConnectorId("trusplex-status"),
  displayName: "Trusplex status watch (in-house)",
  capabilities: [SERVICE_STATUS],
  linkedWrites: [],
  extensions: {
    [SERVICE_STATUS]: [
      {
        key: REPORTS_EXT_KEY,
        description:
          "Most recent crowd report count behind a Downdetector answer.",
        schema: {
          type: "object",
          properties: { latest: { type: "number" } },
          required: ["latest"],
          additionalProperties: false,
        },
        portability: "proprietary",
      },
    ],
  },
  credentialKinds: ["none"],
  catalog: {
    description:
      "Watches public status sources — any Atlassian Statuspage by URL, and Downdetector company pages by slug. Needs no credentials and is provisioned automatically; keyed status APIs arrive as Connections against the same capability.",
    builtIn: true,
  },
};

class StatusWatchInstance
  implements ConnectorInstance, ServiceStatusCapability
{
  readonly connectorId = statusWatchManifest.id;
  readonly accountId;
  private readonly ctx: InstanceContext;
  private readonly downdetectorBase: string;

  constructor(ctx: InstanceContext) {
    this.ctx = ctx;
    this.accountId = ctx.accountId;
    const base = ctx.config?.["downdetectorBaseUrl"];
    this.downdetectorBase =
      typeof base === "string" && base.length > 0
        ? base.replace(/\/+$/, "")
        : DOWNDETECTOR_DEFAULT_BASE;
  }

  async identify(): Promise<string | null> {
    return null; // in-house — no vendor-side account exists (spec §8.4)
  }

  async declare(capability: Capability): Promise<CapabilityDeclaration> {
    if (capability !== SERVICE_STATUS) {
      throw new UnsupportedError(
        `trusplex-status does not implement capability ${capability}`,
      );
    }
    return {
      capability: SERVICE_STATUS,
      supports: [
        SERVICE_STATUS_FEATURES.status,
        SERVICE_STATUS_FEATURES.search,
      ],
      limits: {},
      notes: [
        "Statuspage answers come from the page's public JSON API.",
        "Downdetector answers are read from the public company page, which offers no API — a site change can degrade parsing to unknown, never to a guess.",
      ],
    };
  }

  capability(capability: Capability): unknown {
    return capability === SERVICE_STATUS ? this : null;
  }

  /**
   * A term is a status page URL, a Downdetector page URL, or a company
   * slug. Only targets that actually ANSWERED come back — a candidate is a
   * promise that `currentStatus` works on it.
   */
  async searchServices(term: string): Promise<Resource<MonitoredServiceCore>[]> {
    const candidates: Resource<MonitoredServiceCore>[] = [];
    for (const target of candidateTargetsOf(
      term,
      new URL(this.downdetectorBase).host,
    )) {
      try {
        const status = await this.read(target);
        candidates.push(
          this.envelope(
            SERVICE_STATUS_RESOURCE.service,
            {
              service: serviceIdOf(target),
              name: status.core.name,
              url: status.core.url,
            },
            {},
            status.raw,
          ),
        );
      } catch (error) {
        this.ctx.logger.debug("watch candidate did not answer", {
          term,
          error: String(error),
        });
      }
    }
    return candidates;
  }

  async currentStatus(service: string): Promise<Resource<ServiceStatusCore>> {
    return this.read(parseServiceId(service));
  }

  private async read(
    target: WatchTarget,
  ): Promise<Resource<ServiceStatusCore>> {
    const service = serviceIdOf(target);
    if (target.kind === "statuspage") {
      const answer = await readStatuspage(this.ctx, target.base);
      return this.envelope(
        SERVICE_STATUS_RESOURCE.status,
        {
          service,
          name: answer.name,
          level: answer.level,
          summary: answer.summary,
          checkedAt: this.now(),
          url: answer.url,
        },
        {},
        answer.raw,
      );
    }
    const answer = await readDowndetector(
      this.ctx,
      this.downdetectorBase,
      target.slug,
    );
    return this.envelope(
      SERVICE_STATUS_RESOURCE.status,
      {
        service,
        name: answer.name,
        level: answer.level,
        summary:
          answer.summary ??
          (answer.latestReports !== null
            ? `${answer.latestReports} user reports in the latest window`
            : null),
        checkedAt: this.now(),
        url: answer.url ?? downdetectorPageUrl(this.downdetectorBase, target.slug),
      },
      answer.latestReports !== null
        ? { [REPORTS_EXT_KEY]: { latest: answer.latestReports } }
        : {},
      answer.raw,
    );
  }

  private now(): string {
    return new Date(this.ctx.clock.now()).toISOString();
  }

  private envelope<T extends { service: string }>(
    resourceType: string,
    core: T,
    ext: Record<string, unknown>,
    raw: unknown,
  ): Resource<T> {
    return {
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: SERVICE_STATUS,
        resourceType,
        providerResourceId: core.service,
      }),
      core,
      ext,
      raw,
      meta: {
        accountId: this.ctx.accountId,
        connectorId: this.connectorId,
        fetchedAt: this.now(),
      },
    };
  }
}

export const statusWatchService: Connector = {
  id: statusWatchManifest.id,
  manifest: statusWatchManifest,
  create: (ctx: InstanceContext): ConnectorInstance =>
    new StatusWatchInstance(ctx),
};

export default statusWatchService;
