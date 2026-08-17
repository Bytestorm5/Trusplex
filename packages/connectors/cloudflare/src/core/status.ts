/**
 * Cloudflare status source: www.cloudflarestatus.com is a Statuspage, so
 * the vendor's own health rides on a public JSON API. The instance answers
 * the GENERAL report from the page's rollup; the dns capability narrows to
 * the DNS components — the kernel's capability-specific-over-general
 * fallback, exercised for real.
 */

import {
  NotFoundError,
  ProviderError,
  worstStatusLevel,
  type InstanceContext,
  type StatusHistoryEntry,
  type StatusLevel,
  type StatusReport,
} from "@trusplex/kernel";

const DEFAULT_STATUS_BASE = "https://www.cloudflarestatus.com";

interface SummaryPayload {
  page?: { url?: string };
  status?: { indicator?: string; description?: string };
  components?: Array<{ name?: string; status?: string }>;
}

interface IncidentsPayload {
  incidents?: Array<{
    name?: string;
    impact?: string;
    created_at?: string;
  }>;
}

const INDICATOR_LEVEL: Record<string, StatusLevel> = {
  none: "operational",
  minor: "degraded",
  major: "down",
  critical: "down",
  maintenance: "degraded",
};

const COMPONENT_LEVEL: Record<string, StatusLevel> = {
  operational: "operational",
  degraded_performance: "degraded",
  partial_outage: "degraded",
  major_outage: "down",
  under_maintenance: "degraded",
};

const IMPACT_LEVEL: Record<string, StatusLevel> = {
  none: "operational",
  minor: "degraded",
  major: "down",
  critical: "down",
};

export class CloudflareStatusSource {
  private readonly ctx: InstanceContext;
  private readonly base: string;

  constructor(ctx: InstanceContext) {
    this.ctx = ctx;
    const override = ctx.config?.["statusBaseUrl"];
    this.base =
      typeof override === "string" && override.length > 0
        ? override.replace(/\/+$/, "")
        : DEFAULT_STATUS_BASE;
  }

  /** The page rollup — what "Cloudflare" as a whole says about itself. */
  async overall(): Promise<StatusReport> {
    const summary = await this.fetchJson<SummaryPayload>("/api/v2/summary.json");
    const indicator = summary.status?.indicator ?? "";
    return {
      level: INDICATOR_LEVEL[indicator] ?? "unknown",
      summary: summary.status?.description ?? null,
      checkedAt: this.now(),
      url: summary.page?.url ?? this.base,
    };
  }

  /**
   * The worst status among components matching `pattern` — the
   * capability-specific answer. Components absent from the page degrade to
   * the rollup, not to a guess.
   */
  async componentStatus(pattern: RegExp, label: string): Promise<StatusReport> {
    const summary = await this.fetchJson<SummaryPayload>("/api/v2/summary.json");
    const matching = (summary.components ?? []).filter((component) =>
      pattern.test(component.name ?? ""),
    );
    if (matching.length === 0) return this.overall();

    let level: StatusLevel = "operational";
    const troubled: string[] = [];
    for (const component of matching) {
      const componentLevel = COMPONENT_LEVEL[component.status ?? ""] ?? "unknown";
      if (componentLevel !== "operational") {
        troubled.push(
          `${component.name}: ${(component.status ?? "unknown").replace(/_/g, " ")}`,
        );
      }
      level = worstStatusLevel(level, componentLevel);
    }
    return {
      level,
      summary:
        troubled.length > 0
          ? troubled.join("; ")
          : `All ${label} components operational`,
      checkedAt: this.now(),
      url: summary.page?.url ?? this.base,
    };
  }

  /** Recent incidents off the page, oldest first. */
  async history(): Promise<StatusHistoryEntry[]> {
    const payload = await this.fetchJson<IncidentsPayload>(
      "/api/v2/incidents.json",
    );
    return (payload.incidents ?? [])
      .slice(0, 20)
      .map((incident) => ({
        at: incident.created_at ?? this.now(),
        level: IMPACT_LEVEL[incident.impact ?? ""] ?? "unknown",
        summary: incident.name ?? null,
      }))
      .reverse();
  }

  private async fetchJson<T>(path: string): Promise<T> {
    const url = `${this.base}${path}`;
    await this.ctx.rateLimiter.acquire();
    let response: Response;
    try {
      response = await this.ctx.fetch(url, {
        headers: { accept: "application/json" },
        ...(this.ctx.signal ? { signal: this.ctx.signal } : {}),
      });
    } catch (cause) {
      throw new ProviderError(`Cloudflare status page unreachable: ${url}`, {
        cause,
      });
    }
    if (response.status === 404) {
      throw new NotFoundError(`No status API at ${url}`);
    }
    if (!response.ok) {
      throw new ProviderError(
        `Cloudflare status page answered HTTP ${response.status}: ${url}`,
      );
    }
    return (await response.json()) as T;
  }

  private now(): string {
    return new Date(this.ctx.clock.now()).toISOString();
  }
}
