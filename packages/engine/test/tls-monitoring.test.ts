/**
 * TLS certificate monitoring (ADR-0012): hostnames derive from the
 * project's dns-bound zones, the in-house handshake watcher reports what
 * each one serves, expiry drives the level, and history records
 * transitions — all riding the same tick and interval guards as status
 * sampling.
 */

import { describe, expect, it } from "vitest";
import { ProviderError, asConnectorId } from "@trusplex/kernel";
import {
  createTlsWatchService,
  type TlsProbe,
  type TlsProbeAnswer,
} from "@trusplex/service-tls-watch";
import { makeEngine, CAPS } from "./support.js";
import { FakeVendor, makeVendorAccount } from "./fake-connector.js";
import type { DnsRecordCore } from "@trusplex/capability-dns";

const DAY_MS = 24 * 60 * 60 * 1000;
/** notAfter N days out, with an hour of slack so floor() lands on N. */
const inDays = (days: number): string =>
  new Date(Date.now() + days * DAY_MS + 60 * 60 * 1000).toISOString();

const answer = (overrides: Partial<TlsProbeAnswer> = {}): TlsProbeAnswer => ({
  subject: "acme.dev",
  issuer: "Let's Encrypt",
  altNames: ["acme.dev"],
  notBefore: new Date(Date.now() - 30 * DAY_MS).toISOString(),
  notAfter: inDays(100),
  chainTrusted: true,
  trustError: null,
  raw: { fake: true },
  ...overrides,
});

class FakeProbe implements TlsProbe {
  dialCount = 0;
  readonly answers = new Map<string, TlsProbeAnswer>();
  async inspect(host: string, port: number): Promise<TlsProbeAnswer> {
    this.dialCount += 1;
    const served = this.answers.get(host);
    if (!served) {
      throw new ProviderError(`TLS handshake with ${host}:${port} failed: ECONNREFUSED`);
    }
    return served;
  }
}

const record = (
  name: string,
  type: DnsRecordCore["type"],
  content: string,
): DnsRecordCore => ({ name, type, content, ttl: 300, priority: null });

async function tlsSetup() {
  const vendor = new FakeVendor();
  const data = makeVendorAccount("fp-acme", ["acme.dev"]);
  const zone = data.zones.get("acme.dev")!;
  zone.records.set("r1", record("acme.dev", "A", "203.0.113.9"));
  zone.records.set("r2", record("www.acme.dev", "CNAME", "acme.dev"));
  zone.records.set("r3", record("*.acme.dev", "A", "203.0.113.10")); // undialable
  zone.records.set("r4", record("acme.dev", "TXT", "v=spf1 ~all")); // no address
  vendor.accounts.set("t1", data);

  const probe = new FakeProbe();
  probe.answers.set("acme.dev", answer());
  probe.answers.set("www.acme.dev", answer({ subject: "www.acme.dev", notAfter: inDays(10) }));

  const { engine } = await makeEngine({
    connectors: [vendor.connector(), createTlsWatchService(probe)],
  });
  const project = engine.defaultProject();
  const admin = engine.auth.users.byUsername("admin")!;
  const auth = { kind: "user", userId: admin.id } as const;
  const { account } = await engine.accounts.add({
    connectorId: asConnectorId("fakevendor"),
    label: "Fake Vendor — prod",
    credentials: { kind: "api_token", token: "t1" },
  });
  await engine.bindings.bind({
    projectId: project.id,
    capability: CAPS.dns,
    accountId: account.id,
  });
  return { engine, project, auth, account, vendor, probe, zone };
}

describe("TLS certificates derive from DNS", () => {
  it("discovers dialable hostnames, checks them, and grades expiry", async () => {
    const { engine, project, auth, probe } = await tlsSetup();

    const tick = await engine.jobs.tick();
    expect(tick.tlsChecks).toBe(2);
    expect(probe.dialCount).toBe(2);

    const report = await engine.monitoring.projectMonitoring(auth, project.id);
    expect(report.certificates.map((c) => c.host.hostname)).toEqual([
      "acme.dev",
      "www.acme.dev",
    ]);

    const apex = report.certificates[0]!;
    expect(apex.status.level).toBe("operational");
    expect(apex.status.summary).toContain("Let's Encrypt");
    expect(apex.daysRemaining).toBe(100);
    expect(apex.host.zoneName).toBe("acme.dev");

    const www = report.certificates[1]!;
    expect(www.status.level).toBe("degraded");
    expect(www.status.summary).toContain("expires in 10 days");
    expect(www.daysRemaining).toBe(10);
  });

  it("re-asks nobody inside the interval, and everyone on check-now", async () => {
    const { engine, project, auth, probe } = await tlsSetup();
    await engine.jobs.tick();
    expect(probe.dialCount).toBe(2);

    const second = await engine.jobs.tick();
    expect(second.tlsChecks).toBe(0);
    expect(probe.dialCount).toBe(2);

    const { checked } = await engine.monitoring.refresh(auth, project.id);
    expect(checked).toBeGreaterThanOrEqual(2);
    expect(probe.dialCount).toBe(4);
  });

  it("an expired certificate is an outage, and the change is a transition", async () => {
    const { engine, project, auth, probe } = await tlsSetup();
    await engine.jobs.tick();

    probe.answers.set("acme.dev", answer({ notAfter: inDays(-3) }));
    await engine.monitoring.refresh(auth, project.id);

    const report = await engine.monitoring.projectMonitoring(auth, project.id);
    const apex = report.certificates.find((c) => c.host.hostname === "acme.dev")!;
    expect(apex.status.level).toBe("down");
    expect(apex.status.summary).toContain("expired");
    expect(apex.daysRemaining).toBeLessThan(0);
    const levels = apex.history.map((entry) => entry.level);
    expect(levels).toContain("down");
    expect(levels).toContain("operational");
  });

  it("a host that will not answer is unknown — never a fabricated verdict", async () => {
    const { engine, project, auth, probe } = await tlsSetup();
    probe.answers.delete("www.acme.dev");
    await engine.jobs.tick();

    const report = await engine.monitoring.projectMonitoring(auth, project.id);
    const www = report.certificates.find((c) => c.host.hostname === "www.acme.dev")!;
    expect(www.status.level).toBe("unknown");
    expect(www.status.source).toBe("error");
    expect(www.status.summary).toContain("Certificate check failed");
  });

  it("a hostname that leaves DNS leaves the list", async () => {
    const { engine, project, auth, zone } = await tlsSetup();
    await engine.jobs.tick();

    zone.records.delete("r2"); // www.acme.dev is gone from the zone
    await engine.monitoring.refresh(auth, project.id);

    const report = await engine.monitoring.projectMonitoring(auth, project.id);
    expect(report.certificates.map((c) => c.host.hostname)).toEqual(["acme.dev"]);
  });

  it("a project without dns bound derives nothing", async () => {
    const vendor = new FakeVendor();
    vendor.accounts.set("t1", makeVendorAccount("fp-x", ["x.dev"]));
    const probe = new FakeProbe();
    const { engine } = await makeEngine({
      connectors: [vendor.connector(), createTlsWatchService(probe)],
    });
    const admin = engine.auth.users.byUsername("admin")!;
    const auth = { kind: "user", userId: admin.id } as const;

    await engine.jobs.tick();
    const report = await engine.monitoring.projectMonitoring(
      auth,
      engine.defaultProject().id,
    );
    expect(report.certificates).toEqual([]);
    expect(probe.dialCount).toBe(0);
  });
});
