/**
 * A recorded-fixture EUIPO: the OAuth token endpoint plus the Trademark
 * Search API behind the IBM gateway headers, keyed by developer-portal
 * application so two instances can be exercised together without seeing
 * each other's data. The fake answers exactly the requests auth.ts and
 * mapping.ts build — that IS the recorded contract, and a drift in the
 * connector's requests breaks these tests before it breaks production.
 */

import type { FetchLike } from "@trusplex/kernel";

export interface FakeTrademark {
  applicationNumber: string;
  verbalElement: string;
  status: string;
  niceClasses: number[];
}

export interface FakeApp {
  secret: string;
  trademarks: FakeTrademark[];
}

export function trademark(
  verbalElement: string,
  overrides: Partial<FakeTrademark> = {},
): FakeTrademark {
  return {
    applicationNumber: String(18_000_000 + hash(verbalElement)),
    verbalElement,
    status: "REGISTERED",
    niceClasses: [9],
    ...overrides,
  };
}

export class FakeEuipo {
  private readonly apps = new Map<string, FakeApp>();
  private readonly activeTokens = new Map<string, string>();
  /** How many tokens were minted — the cache assertions read this. */
  tokenRequests = 0;
  /** Client ids currently answering 429 with a Retry-After. */
  readonly throttledClients = new Set<string>();
  /** When true, the search API answers 503 — the token endpoint stays up. */
  apiDown = false;
  /** Every URL requested, for asserting isolation. */
  readonly requests: string[] = [];

  addApp(clientId: string, app: FakeApp): void {
    this.apps.set(clientId, app);
  }

  /** Revoke every outstanding token — the vendor-side expiry case. */
  expireAllTokens(): void {
    this.activeTokens.clear();
  }

  readonly fetch: FetchLike = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.toString());
    this.requests.push(url.toString());

    // The OAuth token endpoint (auth.ts).
    if (url.pathname.endsWith("/oidc/accessToken")) {
      const form = new URLSearchParams(String(init?.body ?? ""));
      const app = this.apps.get(form.get("client_id") ?? "");
      if (
        !app ||
        app.secret !== form.get("client_secret") ||
        form.get("grant_type") !== "client_credentials" ||
        form.get("scope") !== "uid"
      ) {
        return json({ error: "invalid_client" }, 401);
      }
      this.tokenRequests += 1;
      const token = `tok-${form.get("client_id")}-${this.tokenRequests}`;
      this.activeTokens.set(token, form.get("client_id")!);
      return json({
        access_token: token,
        token_type: "Bearer",
        expires_in: 3600,
      });
    }

    // The Trademark Search API behind the IBM gateway.
    if (url.pathname === "/trademark-search/trademarks") {
      const headers = new Headers(init?.headers);
      const clientId = headers.get("x-ibm-client-id") ?? "";
      const bearer = /^Bearer (.+)$/.exec(
        headers.get("authorization") ?? "",
      )?.[1];
      const app = this.apps.get(clientId);
      if (!app || !bearer || this.activeTokens.get(bearer) !== clientId) {
        return json({ httpMessage: "Unauthorized" }, 401);
      }
      if (this.throttledClients.has(clientId)) {
        return new Response(JSON.stringify({ httpMessage: "Too Many Requests" }), {
          status: 429,
          headers: { "retry-after": "11", "content-type": "application/json" },
        });
      }
      if (this.apiDown) {
        return json({ httpMessage: "Service Unavailable" }, 503);
      }

      const rsql = url.searchParams.get("query") ?? "";
      const term = termOf(rsql);
      const statuses = setOf(rsql, "status");
      const classes = setOf(rsql, "niceClasses");
      if (term === null) return json({ title: "unreadable RSQL" }, 400);
      const matches = app.trademarks.filter(
        (candidate) =>
          candidate.verbalElement.toLowerCase().includes(term.toLowerCase()) &&
          (statuses === null || statuses.includes(candidate.status)) &&
          (classes === null ||
            candidate.niceClasses.some((c) => classes.includes(String(c)))),
      );
      const size = Number(url.searchParams.get("size") ?? "10");
      return json({
        trademarks: matches.slice(0, size).map((m) => ({
          applicationNumber: m.applicationNumber,
          status: m.status,
          wordMarkSpecification: { verbalElement: m.verbalElement },
          niceClasses: m.niceClasses,
        })),
        totalElements: matches.length,
        size,
      });
    }

    return json({ httpMessage: `unhandled ${url.pathname}` }, 404);
  };
}

/** Unwraps the quoted wildcard phrase mapping.ts builds. */
function termOf(rsql: string): string | null {
  const match = /verbalElement=="\*(.*?)\*"/s.exec(rsql);
  if (!match) return null;
  return match[1]!.replace(/\\([\\"])/g, "$1");
}

function setOf(rsql: string, field: string): string[] | null {
  const match = new RegExp(`${field}=in=\\(([^)]*)\\)`).exec(rsql);
  if (!match) return null;
  return match[1]!.split(",").map((value) => value.trim());
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** Deterministic ids — recorded fixtures must replay identically. */
function hash(value: string): number {
  let total = 0;
  for (const character of value) {
    total = (total * 31 + character.charCodeAt(0)) % 1_000_000;
  }
  return total;
}
