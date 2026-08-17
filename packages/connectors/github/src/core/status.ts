/**
 * GitHub status source: www.githubstatus.com is a Statuspage, so the
 * vendor's own health rides on a public JSON API. GitHub reports GENERALLY
 * only in this slice — the status page's "Git Operations" component could
 * sharpen git_transport later, exactly the way Cloudflare's DNS component
 * already does for dns.
 *
 * Enterprise Server has no public status page; an instance configured with
 * a custom API base honestly reports unknown rather than github.com's
 * health, unless the operator configures `statusBaseUrl` for their own
 * Statuspage.
 */

import {
  NotFoundError,
  ProviderError,
  UnsupportedError,
  type InstanceContext,
  type StatusHistoryEntry,
  type StatusLevel,
  type StatusReport,
} from "@trusplex/kernel";

const DEFAULT_STATUS_BASE = "https://www.githubstatus.com";

interface SummaryPayload {
  page?: { url?: string };
  status?: { indicator?: string; description?: string };
  incidents?: Array<{ name?: string; impact?: string; created_at?: string }>;
}

const INDICATOR_LEVEL: Record<string, StatusLevel> = {
  none: "operational",
  minor: "degraded",
  major: "down",
  critical: "down",
  maintenance: "degraded",
};

const IMPACT_LEVEL: Record<string, StatusLevel> = {
  none: "operational",
  minor: "degraded",
  major: "down",
  critical: "down",
};

export class GitHubStatusSource {
  private readonly ctx: InstanceContext;
  private readonly base: string | null;

  constructor(ctx: InstanceContext) {
    const statusOverride = ctx.config?.["statusBaseUrl"];
    const apiOverride = ctx.config?.["apiBaseUrl"];
    this.ctx = ctx;
    if (typeof statusOverride === "string" && statusOverride.length > 0) {
      this.base = statusOverride.replace(/\/+$/, "");
    } else if (typeof apiOverride === "string" && apiOverride.length > 0) {
      // Enterprise Server: github.com's status page is not this host's.
      this.base = null;
    } else {
      this.base = DEFAULT_STATUS_BASE;
    }
  }

  async overall(): Promise<StatusReport> {
    const summary = await this.summary();
    return {
      level: INDICATOR_LEVEL[summary.status?.indicator ?? ""] ?? "unknown",
      summary: summary.status?.description ?? null,
      checkedAt: this.now(),
      url: summary.page?.url ?? this.base,
    };
  }

  async history(): Promise<StatusHistoryEntry[]> {
    const summary = await this.summary();
    return (summary.incidents ?? [])
      .slice(0, 20)
      .map((incident) => ({
        at: incident.created_at ?? this.now(),
        level: IMPACT_LEVEL[incident.impact ?? ""] ?? "unknown",
        summary: incident.name ?? null,
      }))
      .reverse();
  }

  private async summary(): Promise<SummaryPayload> {
    if (this.base === null) {
      throw new UnsupportedError(
        "No status page is configured for this GitHub Enterprise host — set statusBaseUrl to its Statuspage to enable reporting",
      );
    }
    const url = `${this.base}/api/v2/summary.json`;
    await this.ctx.rateLimiter.acquire();
    let response: Response;
    try {
      response = await this.ctx.fetch(url, {
        headers: { accept: "application/json" },
        ...(this.ctx.signal ? { signal: this.ctx.signal } : {}),
      });
    } catch (cause) {
      throw new ProviderError(`GitHub status page unreachable: ${url}`, { cause });
    }
    if (response.status === 404) {
      throw new NotFoundError(`No status API at ${url}`);
    }
    if (!response.ok) {
      throw new ProviderError(
        `GitHub status page answered HTTP ${response.status}: ${url}`,
      );
    }
    return (await response.json()) as SummaryPayload;
  }

  private now(): string {
    return new Date(this.ctx.clock.now()).toISOString();
  }
}
