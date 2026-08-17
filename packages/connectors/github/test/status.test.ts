/**
 * General status reporting off www.githubstatus.com. GitHub has no
 * capability-specific report yet, so git_transport falls back to this —
 * the other half of the kernel's fallback contract.
 */

import { describe, expect, it } from "vitest";
import { UnsupportedError, type FetchLike } from "@trusplex/kernel";
import { GIT_TRANSPORT } from "@trusplex/capability-git-transport";
import { isStatusReporter } from "@trusplex/kernel";
import github from "../src/index.js";
import { makeCtx } from "./support.js";

const statusFetch =
  (payload: unknown): FetchLike =>
  async (input) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    if (
      url.host === "www.githubstatus.com" &&
      url.pathname === "/api/v2/summary.json"
    ) {
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response("not found", { status: 404 });
  };

describe("github status reporting", () => {
  it("answers the general report from the status page rollup", async () => {
    const instance = github.create(
      makeCtx({
        accountId: "acct_gh",
        token: "t",
        fetch: statusFetch({
          page: { url: "https://www.githubstatus.com" },
          status: { indicator: "minor", description: "Incident with Git Operations" },
          incidents: [
            { name: "Incident with Git Operations", impact: "minor", created_at: "2026-08-14T10:00:00Z" },
          ],
        }),
      }),
    );

    const report = await instance.status!();
    expect(report.level).toBe("degraded");
    expect(report.summary).toBe("Incident with Git Operations");

    const history = await instance.statusHistory!();
    expect(history).toEqual([
      {
        at: "2026-08-14T10:00:00Z",
        level: "degraded",
        summary: "Incident with Git Operations",
      },
    ]);

    // No capability-specific report: git_transport falls back to general.
    expect(isStatusReporter(instance.capability(GIT_TRANSPORT))).toBe(false);
  });

  it("an Enterprise host does not borrow github.com's health", async () => {
    const instance = github.create(
      makeCtx({
        accountId: "acct_ghe",
        token: "t",
        fetch: statusFetch({ status: { indicator: "none" } }),
        config: { apiBaseUrl: "https://ghe.acme.dev/api/v3" },
      }),
    );
    await expect(instance.status!()).rejects.toThrow(UnsupportedError);
  });

  it("an Enterprise host with its own Statuspage reports from it", async () => {
    const instance = github.create(
      makeCtx({
        accountId: "acct_ghe",
        token: "t",
        fetch: async (input) => {
          const url = new URL(
            typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
          );
          if (url.href === "https://status.ghe.acme.dev/api/v2/summary.json") {
            return new Response(
              JSON.stringify({ status: { indicator: "none", description: "All Systems Operational" } }),
              { status: 200, headers: { "content-type": "application/json" } },
            );
          }
          return new Response("not found", { status: 404 });
        },
        config: {
          apiBaseUrl: "https://ghe.acme.dev/api/v3",
          statusBaseUrl: "https://status.ghe.acme.dev",
        },
      }),
    );
    expect((await instance.status!()).level).toBe("operational");
  });
});
