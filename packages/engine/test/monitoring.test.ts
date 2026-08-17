/**
 * Monitoring: the capability-specific → general → none status fallback,
 * heartbeat sampling with the at-least-once interval guard, transition
 * history, operator notes, and the manual watch flow through the in-house
 * keyless watcher (public Statuspage + Downdetector — never a Connection).
 */

import { describe, expect, it } from "vitest";
import {
  NotFoundError,
  UnsupportedError,
  asCapability,
  type Capability,
  type CapabilityDeclaration,
  type Connector,
  type ConnectorInstance,
  type FetchLike,
  type InstanceContext,
  type StatusLevel,
  type StatusReport,
  asConnectorId,
} from "@trusplex/kernel";
import statusWatchService from "@trusplex/service-status-watch";
import { makeEngine } from "./support.js";

const DNS = asCapability("dns");
const REGISTRATION = asCapability("domain_registration");

/**
 * A vendor whose dns implementation reports for itself while
 * domain_registration stays silent — the fallback's two paths on one
 * connector. Mutate `health` between samples to drive transitions.
 */
class StatusVendor {
  health: {
    general: { level: StatusLevel; summary: string };
    dns: { level: StatusLevel; summary: string } | null;
  } = {
    general: { level: "operational", summary: "All systems operational" },
    dns: { level: "operational", summary: "DNS operational" },
  };

  connector(): Connector {
    const health = () => this.health;
    const connectorId = asConnectorId("statusvendor");
    return {
      id: connectorId,
      manifest: {
        id: connectorId,
        displayName: "Status Vendor",
        capabilities: [DNS, REGISTRATION],
        linkedWrites: [],
        extensions: { [DNS]: [], [REGISTRATION]: [] },
        credentialKinds: ["api_token"],
      },
      create(ctx: InstanceContext): ConnectorInstance {
        const report = (health: { level: StatusLevel; summary: string }): StatusReport => ({
          level: health.level,
          summary: health.summary,
          checkedAt: new Date(ctx.clock.now()).toISOString(),
          url: null,
        });
        const declarationFor = (capability: Capability): CapabilityDeclaration => ({
          capability,
          supports: [],
          limits: {},
        });
        // dns opts into capability-specific reporting; registration does not.
        const dns = {
          async status(): Promise<StatusReport> {
            const current = health().dns;
            if (!current) throw new UnsupportedError("dns status off");
            return report(current);
          },
        };
        const registration = {};
        return {
          connectorId,
          accountId: ctx.accountId,
          identify: async () => "fp-statusvendor",
          declare: async (capability) => declarationFor(capability),
          capability: (capability) =>
            capability === DNS ? dns : capability === REGISTRATION ? registration : null,
          status: async () => report(health().general),
        };
      },
    };
  }
}

/** Serves a Statuspage for status.acme.dev so the in-house watcher answers. */
const statusPageFetch: FetchLike = async (input) => {
  const url = new URL(
    typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
  );
  if (url.host === "status.acme.dev" && url.pathname === "/api/v2/summary.json") {
    return new Response(
      JSON.stringify({
        page: { name: "Acme Cloud", url: "https://status.acme.dev" },
        status: { indicator: "none", description: "All Systems Operational" },
        incidents: [],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }
  return new Response("not found", { status: 404 });
};

async function monitoringSetup() {
  const vendor = new StatusVendor();
  const { engine } = await makeEngine({
    connectors: [vendor.connector(), statusWatchService],
    fetch: statusPageFetch,
  });
  const project = engine.defaultProject();
  const admin = engine.auth.users.byUsername("admin")!;
  const auth = { kind: "user", userId: admin.id } as const;
  const { account } = await engine.accounts.add({
    connectorId: asConnectorId("statusvendor"),
    label: "Status Vendor — prod",
    credentials: { kind: "api_token", token: "t" },
  });
  await engine.bindings.bind({ projectId: project.id, capability: DNS, accountId: account.id });
  await engine.bindings.bind({
    projectId: project.id,
    capability: REGISTRATION,
    accountId: account.id,
  });
  return { engine, project, auth, account, vendor };
}

describe("dependency status: the fallback, resolved", () => {
  it("capability-specific beats general; silence falls back to general", async () => {
    const { engine, project, auth, account, vendor } = await monitoringSetup();
    vendor.health.general = { level: "degraded", summary: "Minor incident" };
    vendor.health.dns = { level: "operational", summary: "DNS fine" };

    await engine.jobs.tick();
    const report = await engine.monitoring.projectMonitoring(auth, project.id);
    const dependency = report.dependencies.find((d) => d.accountId === account.id)!;

    const dns = dependency.capabilities.find((c) => c.capability === DNS)!;
    expect(dns.source).toBe("capability");
    expect(dns.level).toBe("operational");
    expect(dns.summary).toBe("DNS fine");

    const registration = dependency.capabilities.find(
      (c) => c.capability === REGISTRATION,
    )!;
    expect(registration.source).toBe("general");
    expect(registration.level).toBe("degraded");
    expect(registration.summary).toBe("Minor incident");

    expect(dependency.overall).toBe("degraded");
    expect(dependency.connectionStatus).toBe("active");
  });

  it("a connector with nothing to say is unknown, not operational", async () => {
    const { engine, project, auth, vendor } = await monitoringSetup();
    // Break both reports: the engine records the failure honestly.
    vendor.health.dns = null;
    const silent = await engine.accounts.add({
      connectorId: asConnectorId("statusvendor"),
      label: "will-report-errors",
      credentials: { kind: "api_token", token: "t2" },
    });
    await engine.bindings.bind({
      projectId: project.id,
      capability: DNS,
      accountId: silent.account.id,
    });
    await engine.jobs.tick();
    const report = await engine.monitoring.projectMonitoring(auth, project.id);
    const dependency = report.dependencies.find(
      (d) => d.accountId === silent.account.id,
    )!;
    const dns = dependency.capabilities.find((c) => c.capability === DNS)!;
    expect(dns.source).toBe("error");
    expect(dns.level).toBe("unknown");
    expect(dns.summary).toContain("Status check failed");
  });

  it("samples are interval-guarded and history records transitions only", async () => {
    const { engine, project, auth, vendor } = await monitoringSetup();

    const first = await engine.jobs.tick();
    expect(first.statusChecks).toBeGreaterThan(0);
    // Immediately again: nothing is due — a hammering heartbeat re-asks nobody.
    const second = await engine.jobs.tick();
    expect(second.statusChecks).toBe(0);

    // A level change becomes one history transition after a forced refresh.
    vendor.health.dns = { level: "down", summary: "DNS outage" };
    await engine.monitoring.refresh(auth, project.id);
    const report = await engine.monitoring.projectMonitoring(auth, project.id);
    const dependency = report.dependencies[0]!;
    expect(dependency.overall).toBe("down");
    const dnsTransitions = dependency.history.filter(
      (point) => point.capability === DNS,
    );
    expect(dnsTransitions.length).toBe(2);
    expect(dnsTransitions[0]!.level).toBe("down");
    expect(dnsTransitions[1]!.level).toBe("operational");
  });
});

describe("notes", () => {
  it("stores an operator note per dependency and audits the edit", async () => {
    const { engine, project, auth, account } = await monitoringSetup();
    await engine.monitoring.setNote(
      auth,
      project.id,
      `account:${account.id}`,
      "Owns the apex zone; page @sam before touching.",
    );
    const report = await engine.monitoring.projectMonitoring(auth, project.id);
    expect(report.dependencies[0]!.note).toBe(
      "Owns the apex zone; page @sam before touching.",
    );
    const event = engine.audit.list().find((row) => row.action === "monitoring.note")!;
    expect(event.accountId).toBe(account.id);
    expect(event.diff).toEqual({
      before: null,
      after: "Owns the apex zone; page @sam before touching.",
    });

    // Clearing deletes the row and audits the removal.
    await engine.monitoring.setNote(auth, project.id, `account:${account.id}`, "");
    const cleared = await engine.monitoring.projectMonitoring(auth, project.id);
    expect(cleared.dependencies[0]!.note).toBeNull();
  });

  it("rejects notes on targets outside the project", async () => {
    const { engine, project, auth } = await monitoringSetup();
    await expect(
      engine.monitoring.setNote(auth, project.id, "account:acct_nope", "x"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("watched services through the in-house keyless watcher", () => {
  it("search → watch → sampled status → unwatch, audited throughout", async () => {
    const { engine, project, auth } = await monitoringSetup();

    const sources = await engine.monitoring.searchWatchable(
      auth,
      project.id,
      "https://status.acme.dev",
    );
    const inHouse = sources.find((s) => s.connectorId === "trusplex-status")!;
    expect(inHouse.accountId).toBeNull();
    expect(inHouse.candidates).toEqual([
      {
        service: "statuspage:https://status.acme.dev",
        name: "Acme Cloud",
        url: "https://status.acme.dev",
      },
    ]);

    const monitor = await engine.monitoring.watch(auth, project.id, {
      connectorId: inHouse.connectorId,
      accountId: null,
      service: "statuspage:https://status.acme.dev",
    });
    expect(monitor.name).toBe("Acme Cloud");

    const report = await engine.monitoring.projectMonitoring(auth, project.id);
    expect(report.watched).toHaveLength(1);
    expect(report.watched[0]!.status.level).toBe("operational");
    expect(report.watched[0]!.status.source).toBe("external");
    expect(report.watched[0]!.sourceLabel).toBe("Trusplex status watch (in-house)");

    // Watching twice is a conflict, not a duplicate row.
    await expect(
      engine.monitoring.watch(auth, project.id, {
        connectorId: inHouse.connectorId,
        accountId: null,
        service: "statuspage:https://status.acme.dev",
      }),
    ).rejects.toThrow(/already watched/);

    await engine.monitoring.unwatch(auth, project.id, monitor.id);
    const after = await engine.monitoring.projectMonitoring(auth, project.id);
    expect(after.watched).toHaveLength(0);
    expect(
      engine.audit.list().map((row) => row.action),
    ).toEqual(expect.arrayContaining(["monitoring.watch", "monitoring.unwatch"]));
  });

  it("never creates a watch for a target nothing answered for", async () => {
    const { engine, project, auth } = await monitoringSetup();
    await expect(
      engine.monitoring.watch(auth, project.id, {
        connectorId: asConnectorId("trusplex-status"),
        accountId: null,
        service: "statuspage:https://status.gone.example",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    const report = await engine.monitoring.projectMonitoring(auth, project.id);
    expect(report.watched).toHaveLength(0);
  });
});
