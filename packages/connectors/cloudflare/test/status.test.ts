/**
 * Status reporting: the instance answers with the vendor rollup, the dns
 * capability narrows to the DNS components. This is the kernel fallback
 * exercised both ways — a Workers incident degrades the general report but
 * not the dns one; a DNS outage does the reverse.
 */

import { describe, expect, it } from "vitest";
import { DNS, type DnsCapability } from "@trusplex/capability-dns";
import { isStatusReporter } from "@trusplex/kernel";
import cloudflare from "../src/index.js";
import { FakeCloudflare, loadDataset } from "./fake-cloudflare.js";
import { makeCtx } from "./support.js";

const make = (fake: FakeCloudflare) => {
  fake.addToken("t", loadDataset("acme"));
  return cloudflare.create(
    makeCtx({ accountId: "acct_x", token: "t", fetch: fake.fetch }),
  );
};

describe("cloudflare status reporting", () => {
  it("general and dns reports agree when everything is up", async () => {
    const instance = make(new FakeCloudflare());
    const general = await instance.status!();
    expect(general.level).toBe("operational");
    expect(general.summary).toBe("All Systems Operational");

    const dns = instance.capability(DNS) as DnsCapability;
    expect(isStatusReporter(dns)).toBe(true);
    const specific = await (dns as DnsCapability & { status(): Promise<{ level: string; summary: string | null }> }).status();
    expect(specific.level).toBe("operational");
    expect(specific.summary).toBe("All DNS components operational");
  });

  it("a non-DNS incident degrades the general report, not the dns one", async () => {
    const fake = new FakeCloudflare();
    fake.statusPage.indicator = "minor";
    fake.statusPage.description = "Minor Service Outage";
    fake.statusPage.components = fake.statusPage.components.map((component) =>
      component.name === "Workers"
        ? { ...component, status: "degraded_performance" }
        : component,
    );
    const instance = make(fake);

    const general = await instance.status!();
    expect(general.level).toBe("degraded");

    const dns = instance.capability(DNS) as DnsCapability & {
      status(): Promise<{ level: string }>;
    };
    expect((await dns.status()).level).toBe("operational");
  });

  it("a DNS outage is sharper in the dns report than in the rollup", async () => {
    const fake = new FakeCloudflare();
    fake.statusPage.indicator = "minor";
    fake.statusPage.description = "Minor Service Outage";
    fake.statusPage.components = fake.statusPage.components.map((component) =>
      component.name === "Authoritative DNS"
        ? { ...component, status: "major_outage" }
        : component,
    );
    const instance = make(fake);

    expect((await instance.status!()).level).toBe("degraded");

    const dns = instance.capability(DNS) as DnsCapability & {
      status(): Promise<{ level: string; summary: string | null }>;
    };
    const specific = await dns.status();
    expect(specific.level).toBe("down");
    expect(specific.summary).toContain("Authoritative DNS: major outage");
  });

  it("reports incident history oldest first", async () => {
    const fake = new FakeCloudflare();
    fake.statusPage.incidents = [
      { name: "API elevated errors", impact: "minor", created_at: "2026-08-13T09:00:00Z" },
      { name: "DNS resolution failures", impact: "critical", created_at: "2026-08-10T02:00:00Z" },
    ];
    const instance = make(fake);
    const history = await instance.statusHistory!();
    expect(history.map((entry) => entry.summary)).toEqual([
      "DNS resolution failures",
      "API elevated errors",
    ]);
    expect(history.map((entry) => entry.level)).toEqual(["down", "degraded"]);
  });
});
