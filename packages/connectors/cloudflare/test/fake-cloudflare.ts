/**
 * A stateful fake of the Cloudflare v4 API, seeded from recorded response
 * shapes in fixtures/. This is the "recorded cassette" layer for PR CI
 * (spec §10); the nightly conformance run swaps it for live credentials.
 */

import { readFileSync } from "node:fs";
import type { FetchLike } from "@trusplex/kernel";

interface Dataset {
  accounts: Array<{ id: string; name: string }>;
  zones: Array<Record<string, unknown> & { id: string; name: string }>;
  records: Record<string, Array<Record<string, unknown> & { id: string }>>;
  registrarDomains: Array<Record<string, unknown> & { name: string }>;
}

export function loadDataset(name: "acme" | "personal"): Dataset {
  return JSON.parse(
    readFileSync(new URL(`./fixtures/dataset-${name}.json`, import.meta.url), "utf8"),
  ) as Dataset;
}

const ok = (result: unknown, info?: Record<string, unknown>) =>
  new Response(
    JSON.stringify({
      success: true,
      errors: [],
      result,
      ...(info ? { result_info: info } : {}),
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

const fail = (status: number, code: number, message: string) =>
  new Response(
    JSON.stringify({ success: false, errors: [{ code, message }], result: null }),
    { status, headers: { "content-type": "application/json" } },
  );

const page = (items: unknown[]) => ({
  page: 1,
  per_page: 100,
  total_pages: 1,
  total_count: items.length,
});

let nextId = 0xa000;

/**
 * One fake serves many tokens; each token maps to an isolated, deep-cloned
 * dataset. Cross-talk between tokens is therefore impossible unless the
 * connector itself leaks state — which is what multi-instance.test.ts
 * exists to catch.
 */
/** Statuspage-shaped payload served for www.cloudflarestatus.com. */
export interface FakeStatusPage {
  indicator: string;
  description: string;
  components: Array<{ name: string; status: string }>;
  incidents: Array<{ name: string; impact: string; created_at: string }>;
}

export const healthyStatusPage = (): FakeStatusPage => ({
  indicator: "none",
  description: "All Systems Operational",
  components: [
    { name: "Cloudflare Sites and Services - DNS", status: "operational" },
    { name: "Authoritative DNS", status: "operational" },
    { name: "API", status: "operational" },
    { name: "Workers", status: "operational" },
  ],
  incidents: [],
});

export class FakeCloudflare {
  private readonly datasets = new Map<string, Dataset>();
  /** When set, every request for this token 429s with Retry-After. */
  readonly throttledTokens = new Set<string>();
  /** The vendor status page — keyless, shared across every token. */
  statusPage: FakeStatusPage = healthyStatusPage();
  requestCount = 0;

  addToken(token: string, dataset: Dataset): void {
    this.datasets.set(token, structuredClone(dataset));
  }

  readonly fetch: FetchLike = async (input, init) => {
    this.requestCount += 1;
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

    // The status page is not the API: public, unauthenticated, own host.
    if (url.host === "www.cloudflarestatus.com") {
      return this.routeStatusPage(url);
    }

    const headers = new Headers(init?.headers);
    const auth = headers.get("authorization") ?? "";
    const token = auth.replace(/^Bearer /, "");
    const data = this.datasets.get(token);
    if (!data) {
      return fail(403, 9109, "Invalid access token");
    }
    if (this.throttledTokens.has(token)) {
      return new Response(
        JSON.stringify({ success: false, errors: [{ code: 971, message: "Rate limited" }], result: null }),
        { status: 429, headers: { "retry-after": "2" } },
      );
    }

    const method = init?.method ?? "GET";
    const path = url.pathname.replace(/^\/client\/v4/, "");
    const body =
      init?.body && typeof init.body === "string"
        ? (JSON.parse(init.body) as Record<string, unknown>)
        : undefined;

    return this.route(method, path, url, data, body);
  };

  private routeStatusPage(url: URL): Response {
    const body = (payload: unknown) =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    if (url.pathname === "/api/v2/summary.json") {
      return body({
        page: { name: "Cloudflare", url: "https://www.cloudflarestatus.com" },
        status: {
          indicator: this.statusPage.indicator,
          description: this.statusPage.description,
        },
        components: this.statusPage.components,
        incidents: this.statusPage.incidents,
      });
    }
    if (url.pathname === "/api/v2/incidents.json") {
      return body({ incidents: this.statusPage.incidents });
    }
    return new Response("not found", { status: 404 });
  }

  private route(
    method: string,
    path: string,
    url: URL,
    data: Dataset,
    body: Record<string, unknown> | undefined,
  ): Response {
    // GET /accounts
    if (method === "GET" && path === "/accounts") {
      return ok(data.accounts, page(data.accounts));
    }

    // GET /zones[?name=]
    if (method === "GET" && path === "/zones") {
      const name = url.searchParams.get("name");
      const zones = name
        ? data.zones.filter((z) => z.name === name)
        : data.zones;
      return ok(zones, page(zones));
    }

    // /zones/:zoneId/dns_records[/:recordId]
    const records = path.match(/^\/zones\/([^/]+)\/dns_records(?:\/([^/]+))?$/);
    if (records) {
      const [, zoneId, recordId] = records;
      const zoneRecords = data.records[zoneId!];
      if (!zoneRecords) return fail(404, 1001, "Unknown zone");

      if (!recordId) {
        if (method === "GET") return ok(zoneRecords, page(zoneRecords));
        if (method === "POST") {
          const name = String(body?.["name"] ?? "");
          const type = String(body?.["type"] ?? "");
          const content = String(body?.["content"] ?? "");
          if (!name || !type || !content) {
            return fail(400, 9005, "Required field missing");
          }
          const duplicate = zoneRecords.find(
            (r) => r["name"] === name && r["type"] === type && r["content"] === content,
          );
          if (duplicate) {
            return fail(409, 81057, "Record already exists.");
          }
          const created = {
            id: (nextId++).toString(16).padStart(32, "0"),
            zone_id: zoneId!,
            name,
            type,
            content,
            ttl: (body?.["ttl"] as number | undefined) ?? 1,
            ...(body?.["priority"] !== undefined ? { priority: body["priority"] } : {}),
            proxiable: type === "A" || type === "AAAA" || type === "CNAME",
            proxied: (body?.["proxied"] as boolean | undefined) ?? false,
            comment: (body?.["comment"] as string | undefined) ?? null,
            tags: (body?.["tags"] as string[] | undefined) ?? [],
          };
          zoneRecords.push(created);
          return ok(created);
        }
      } else {
        const index = zoneRecords.findIndex((r) => r.id === recordId);
        if (index === -1) return fail(404, 81044, "Record does not exist.");
        const existing = zoneRecords[index]!;
        if (method === "GET") return ok(existing);
        if (method === "PATCH") {
          const updated = { ...existing, ...(body ?? {}) };
          zoneRecords[index] = updated;
          return ok(updated);
        }
        if (method === "DELETE") {
          zoneRecords.splice(index, 1);
          return ok({ id: recordId });
        }
      }
    }

    // /accounts/:accountId/registrar/domains[/:domain]
    const registrar = path.match(
      /^\/accounts\/([^/]+)\/registrar\/domains(?:\/([^/]+))?$/,
    );
    if (registrar) {
      const [, accountId, domain] = registrar;
      if (!data.accounts.some((a) => a.id === accountId)) {
        return fail(403, 9109, "Unauthorized to access requested resource");
      }
      if (!domain) {
        if (method === "GET")
          return ok(data.registrarDomains, page(data.registrarDomains));
      } else {
        const found = data.registrarDomains.find((d) => d.name === domain);
        if (!found) return fail(404, 1001, "Domain not found");
        if (method === "GET") return ok(found);
        if (method === "PUT") {
          if (body?.["auto_renew"] !== undefined) {
            found["auto_renew"] = body["auto_renew"];
          }
          return ok(found);
        }
      }
    }

    return fail(404, 7000, `No route for ${method} ${path}`);
  }
}
