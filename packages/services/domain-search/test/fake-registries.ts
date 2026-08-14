/**
 * Recorded-shape fakes for IANA RDAP bootstrap, registry RDAP servers, and
 * DNS-over-HTTPS — the network the domain_search service talks to.
 */

import type { FetchLike } from "@trusplex/kernel";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

export interface FakeWorld {
  /** Domains that exist at the registry, with optional expiry. */
  registered: Map<string, { expiresAt?: string }>;
  /** Domains with live DNS (NS + A answers). */
  delegated: Set<string>;
}

export function makeFakeRegistryFetch(world: FakeWorld): FetchLike {
  return async (input, init) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );

    // IANA bootstrap
    if (url.hostname === "data.iana.org" && url.pathname === "/rdap/dns.json") {
      return json(200, {
        description: "RDAP bootstrap file for Domain Name System registrations",
        publication: "2026-08-01T00:00:00Z",
        services: [
          [["com", "net"], ["https://rdap.verisign.com/com/v1/"]],
          [["dev", "app"], ["https://rdap.nominet.uk/dev/"]],
          [["io"], ["https://rdap.identitydigital.services/rdap/"]],
        ],
        version: "1.0",
      });
    }

    // Registry RDAP servers
    if (url.pathname.includes("/domain/")) {
      const name = decodeURIComponent(
        url.pathname.slice(url.pathname.lastIndexOf("/domain/") + "/domain/".length),
      ).toLowerCase();
      const entry = world.registered.get(name);
      if (!entry) {
        return json(404, {
          errorCode: 404,
          title: "Not Found",
          description: ["The domain you are seeking is not registered."],
        });
      }
      return json(200, {
        objectClassName: "domain",
        ldhName: name.toUpperCase(),
        status: ["client transfer prohibited"],
        events: [
          { eventAction: "registration", eventDate: "2020-01-01T00:00:00Z" },
          ...(entry.expiresAt
            ? [{ eventAction: "expiration", eventDate: entry.expiresAt }]
            : []),
        ],
      });
    }

    // DNS-over-HTTPS (cloudflare-dns.com/dns-query?name=&type=)
    if (url.pathname === "/dns-query") {
      const name = (url.searchParams.get("name") ?? "").toLowerCase();
      const type = url.searchParams.get("type") ?? "A";
      const has = world.delegated.has(name);
      const answers =
        type === "NS" && has
          ? [
              { name, type: 2, TTL: 3600, data: "ns1.fake-dns.test." },
              { name, type: 2, TTL: 3600, data: "ns2.fake-dns.test." },
            ]
          : type === "A" && has
            ? [{ name, type: 1, TTL: 300, data: "203.0.113.99" }]
            : [];
      return json(200, {
        Status: has ? 0 : 3,
        TC: false,
        RD: true,
        RA: true,
        Question: [{ name, type: type === "NS" ? 2 : 1 }],
        ...(answers.length > 0 ? { Answer: answers } : {}),
      });
    }

    // Configured trademark source (used only when config.trademarkApiUrl set)
    if (url.hostname === "trademarks.internal.test") {
      const term = url.searchParams.get("term") ?? "";
      const hits = term === "encumbered" ? 3 : 0;
      return json(200, {
        registries: [
          { registry: "USPTO (US)", hits, url: "https://tmsearch.uspto.gov" },
          { registry: "EUIPO (EU)", hits: 0, url: "https://euipo.europa.eu" },
        ],
      });
    }

    void init;
    return json(404, { error: `no fake route for ${url.href}` });
  };
}
