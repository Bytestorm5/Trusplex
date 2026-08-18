/**
 * A stateful fake of the Cloudflare v4 API, seeded from recorded response
 * shapes in fixtures/. This is the "recorded cassette" layer for PR CI
 * (spec §10); the nightly conformance run swaps it for live credentials.
 */

import { readFileSync } from "node:fs";
import type { FetchLike } from "@trusplex/kernel";

interface WorkersDataset {
  scripts: Array<Record<string, unknown> & { id: string }>;
  /**
   * Per-script settings. secret_text bindings CARRY their text here; the
   * fake strips it on GET (write-only, like the real API) and uses it for
   * inherit-on-PATCH semantics.
   */
  settings: Record<string, Record<string, unknown> & { bindings?: FakeBinding[] }>;
  versions: Record<string, Array<Record<string, unknown> & { id: string; number: number }>>;
  /** Newest first, like the real API. */
  deployments: Record<string, FakeDeployment[]>;
  domains: Array<Record<string, unknown> & { hostname: string; service: string }>;
  kvNamespaces: Array<{ id: string; title?: string }>;
  d1Databases: Array<{ uuid: string; name?: string }>;
}

type FakeBinding = Record<string, unknown> & { type: string; name: string };

interface FakeDeployment {
  id: string;
  strategy: string;
  versions: Array<{ version_id: string; percentage: number }>;
  [key: string]: unknown;
}

interface Dataset {
  accounts: Array<{ id: string; name: string }>;
  zones: Array<Record<string, unknown> & { id: string; name: string }>;
  records: Record<string, Array<Record<string, unknown> & { id: string }>>;
  registrarDomains: Array<Record<string, unknown> & { name: string }>;
  workers?: WorkersDataset;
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

    const workersResponse = this.routeWorkers(method, path, data, body);
    if (workersResponse) return workersResponse;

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

  /** Workers control-plane routes: scripts, settings, versions, deployments, domains, KV, D1. */
  private routeWorkers(
    method: string,
    path: string,
    data: Dataset,
    body: Record<string, unknown> | undefined,
  ): Response | null {
    const accountScoped = path.match(/^\/accounts\/([^/]+)\/(workers|storage|d1)\/(.*)$/);
    if (!accountScoped) return null;
    const [, accountId, section, rest] = accountScoped;
    if (!data.accounts.some((a) => a.id === accountId)) {
      return fail(403, 9109, "Unauthorized to access requested resource");
    }
    const workers = data.workers;
    if (!workers) return fail(404, 7000, `No route for ${method} ${path}`);

    if (section === "storage" && rest === "kv/namespaces" && method === "GET") {
      return ok(workers.kvNamespaces, page(workers.kvNamespaces));
    }
    if (section === "d1" && rest === "database" && method === "GET") {
      return ok(workers.d1Databases, page(workers.d1Databases));
    }
    if (section !== "workers") return fail(404, 7000, `No route for ${method} ${path}`);

    if (rest === "scripts" && method === "GET") {
      return ok(workers.scripts, page(workers.scripts));
    }
    if (rest === "domains" && method === "GET") {
      return ok(workers.domains, page(workers.domains));
    }

    const script = rest!.match(/^scripts\/([^/]+)\/(settings|versions|deployments)$/);
    if (!script) return fail(404, 7000, `No route for ${method} ${path}`);
    const [, scriptName, leaf] = script;
    if (!workers.scripts.some((s) => s.id === scriptName)) {
      return fail(404, 10007, "workers.api.error.script_not_found");
    }

    if (leaf === "settings") {
      const settings = workers.settings[scriptName!] ?? { bindings: [] };
      if (method === "GET") {
        // secret_text values are write-only: present in the dataset, never served.
        return ok({
          ...settings,
          bindings: (settings.bindings ?? []).map((binding) =>
            binding.type === "secret_text"
              ? { ...binding, text: undefined }
              : binding,
          ),
        });
      }
      if (method === "PATCH") {
        const incoming = (body?.["bindings"] as FakeBinding[] | undefined) ?? [];
        const stored = settings.bindings ?? [];
        const next: FakeBinding[] = [];
        for (const binding of incoming) {
          if (binding.type === "secret_text" && binding["text"] === undefined) {
            // Inherit semantics: a secret sent without a value keeps the
            // stored one; a secret that never existed cannot be inherited.
            const existing = stored.find(
              (b) => b.type === "secret_text" && b.name === binding.name,
            );
            if (!existing) {
              return fail(
                400,
                10021,
                `binding ${binding.name} has no value to inherit`,
              );
            }
            next.push({ ...binding, text: existing["text"] });
          } else {
            next.push(binding);
          }
        }
        workers.settings[scriptName!] = { ...settings, bindings: next };
        return ok({
          ...workers.settings[scriptName!],
          bindings: next.map((binding) =>
            binding.type === "secret_text"
              ? { ...binding, text: undefined }
              : binding,
          ),
        });
      }
    }

    if (leaf === "versions" && method === "GET") {
      return ok({ items: workers.versions[scriptName!] ?? [] });
    }

    if (leaf === "deployments") {
      const deployments = workers.deployments[scriptName!] ?? [];
      if (method === "GET") return ok({ deployments });
      if (method === "POST") {
        const versions = workers.versions[scriptName!] ?? [];
        const requested =
          (body?.["versions"] as Array<{ version_id: string; percentage: number }> | undefined) ?? [];
        const targets = requested.map((entry) =>
          versions.find((v) => v.id === entry.version_id),
        );
        if (targets.some((t) => t === undefined)) {
          return fail(404, 10215, "workers.api.error.version_not_found");
        }
        // The real API refuses rollback across a deployed version that
        // changed Durable Object migrations — the fake enforces it too, so
        // a connector that skipped its own pre-check still fails loudly.
        const deployedIds = new Set(
          deployments.flatMap((d) => d.versions.map((v) => v.version_id)),
        );
        const minTarget = Math.min(...targets.map((t) => t!.number));
        const boundary = versions.find(
          (v) =>
            v.number > minTarget &&
            deployedIds.has(v.id) &&
            v["migrations"] != null &&
            Object.keys(v["migrations"] as object).length > 0,
        );
        if (boundary) {
          return fail(
            409,
            10220,
            "workers.api.error.rollback_blocked_durable_object_migrations",
          );
        }
        const created: FakeDeployment = {
          id: (nextId++).toString(16).padStart(32, "0"),
          strategy: String(body?.["strategy"] ?? "percentage"),
          versions: requested,
          source: "api",
        };
        deployments.unshift(created);
        workers.deployments[scriptName!] = deployments;
        return ok(created);
      }
    }

    return fail(404, 7000, `No route for ${method} ${path}`);
  }
}
