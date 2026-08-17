/**
 * The email wizard: plans are computed from the live zone (create vs
 * update vs noop, with honest warnings), and apply funnels every write
 * through dns.requestEdit — per-record audit and propagation, plus one
 * wizard-level audit event.
 */

import { describe, expect, it } from "vitest";
import { ValidationError, NotFoundError, asConnectorId } from "@trusplex/kernel";
import { makeEngine, CAPS } from "./support.js";
import { FakeVendor, makeVendorAccount } from "./fake-connector.js";
import type { EmailSetupInput } from "../src/index.js";

async function wizardSetup() {
  const vendor = new FakeVendor();
  vendor.accounts.set("t1", makeVendorAccount("fp-acme", ["acme.dev"]));
  const { engine } = await makeEngine({ connectors: [vendor.connector()] });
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
  const zones = await engine.dns.listZones(auth, project.id);
  const zone = zones.find((entry) => entry.zone.core.name === "acme.dev")!;
  return { engine, project, auth, account, vendor, zone };
}

const fullInput = (zone: string): EmailSetupInput => ({
  zone: zone as never,
  spf: {
    senders: [{ mechanism: "include", value: "_spf.google.com" }],
    all: "softfail",
  },
  dkim: [{ selector: "google", value: "v=DKIM1; k=rsa; p=MIIBIjANBgkq" }],
  dmarc: { policy: "quarantine", rua: "dmarc@acme.dev" },
});

describe("email wizard: planning", () => {
  it("plans three creates on an empty zone, with exact record contents", async () => {
    const { engine, project, auth, zone } = await wizardSetup();
    const plan = await engine.wizards.planEmailSetup(
      auth,
      project.id,
      fullInput(zone.zone.urn),
    );

    expect(plan.zone.name).toBe("acme.dev");
    expect(plan.steps.map((step) => [step.key, step.action])).toEqual([
      ["spf", "create"],
      ["dkim:google", "create"],
      ["dmarc", "create"],
    ]);
    const byKey = new Map(plan.steps.map((step) => [step.key, step]));
    expect(byKey.get("spf")).toMatchObject({
      recordName: "acme.dev",
      proposed: "v=spf1 include:_spf.google.com ~all",
      current: null,
    });
    expect(byKey.get("dkim:google")).toMatchObject({
      recordName: "google._domainkey.acme.dev",
      proposed: "v=DKIM1; k=rsa; p=MIIBIjANBgkq",
    });
    expect(byKey.get("dmarc")).toMatchObject({
      recordName: "_dmarc.acme.dev",
      proposed: "v=DMARC1; p=quarantine; rua=mailto:dmarc@acme.dev",
    });
    // Sending-only zone: the wizard says so instead of implying mail works.
    expect(plan.warnings.some((warning) => warning.includes("no MX"))).toBe(true);
  });

  it("recognises existing records: update when different, noop when identical", async () => {
    const { engine, project, auth, vendor, zone } = await wizardSetup();
    const records = vendor.accounts.get("t1")!.zones.get("acme.dev")!.records;
    records.set("spf", {
      name: "acme.dev",
      type: "TXT",
      content: "v=spf1 include:old.example ~all",
      ttl: 300,
      priority: null,
    });
    records.set("dmarc", {
      name: "_dmarc.acme.dev",
      type: "TXT",
      content: "v=DMARC1; p=quarantine; rua=mailto:dmarc@acme.dev",
      ttl: 300,
      priority: null,
    });

    const plan = await engine.wizards.planEmailSetup(
      auth,
      project.id,
      fullInput(zone.zone.urn),
    );
    const byKey = new Map(plan.steps.map((step) => [step.key, step]));
    expect(byKey.get("spf")).toMatchObject({
      action: "update",
      current: "v=spf1 include:old.example ~all",
    });
    expect(byKey.get("spf")!.record).not.toBeNull();
    expect(byKey.get("dmarc")).toMatchObject({ action: "noop" });
    expect(byKey.get("dkim:google")).toMatchObject({ action: "create" });
  });

  it("warns about the traps: multiple SPF, p=none without rua, enforcing with nothing to align", async () => {
    const { engine, project, auth, vendor, zone } = await wizardSetup();
    const records = vendor.accounts.get("t1")!.zones.get("acme.dev")!.records;
    records.set("spf1", {
      name: "acme.dev",
      type: "TXT",
      content: "v=spf1 include:a.example ~all",
      ttl: 300,
      priority: null,
    });
    records.set("spf2", {
      name: "acme.dev",
      type: "TXT",
      content: "v=spf1 include:b.example ~all",
      ttl: 300,
      priority: null,
    });

    const spfPlan = await engine.wizards.planEmailSetup(auth, project.id, {
      zone: zone.zone.urn,
      spf: { senders: [], all: "softfail" },
    });
    expect(spfPlan.warnings.some((w) => w.includes("2 SPF records"))).toBe(true);

    const nonePlan = await engine.wizards.planEmailSetup(auth, project.id, {
      zone: zone.zone.urn,
      dmarc: { policy: "none" },
    });
    // A validator that knows p=none isn't finished.
    expect(nonePlan.warnings.some((w) => w.includes("p=none without rua"))).toBe(
      true,
    );

    const bare = await wizardSetup();
    const rejectPlan = await bare.engine.wizards.planEmailSetup(
      bare.auth,
      bare.project.id,
      { zone: bare.zone.zone.urn, dmarc: { policy: "reject" } },
    );
    expect(
      rejectPlan.warnings.some((w) => w.includes("has neither")),
    ).toBe(true);
  });

  it("rejects what it cannot honestly publish", async () => {
    const { engine, project, auth, zone } = await wizardSetup();
    await expect(
      engine.wizards.planEmailSetup(auth, project.id, { zone: zone.zone.urn }),
    ).rejects.toThrow(ValidationError);
    await expect(
      engine.wizards.planEmailSetup(auth, project.id, {
        zone: zone.zone.urn,
        spf: { senders: [{ mechanism: "include" }], all: "softfail" },
      }),
    ).rejects.toThrow(ValidationError);
    await expect(
      engine.wizards.planEmailSetup(auth, project.id, {
        zone: zone.zone.urn,
        dmarc: { policy: "quarantine", rua: "not-an-address" },
      }),
    ).rejects.toThrow(ValidationError);
    await expect(
      engine.wizards.planEmailSetup(auth, project.id, {
        zone: "trusplex:acct_nobody:dns:zone:zzz" as never,
        dmarc: { policy: "none" },
      }),
    ).rejects.toThrow(NotFoundError);
  });
});

describe("email wizard: applying", () => {
  it("writes through requestEdit — records land, changes track, audit shows both layers", async () => {
    const { engine, project, auth, vendor, zone } = await wizardSetup();
    const result = await engine.wizards.applyEmailSetup(
      auth,
      project.id,
      fullInput(zone.zone.urn),
    );

    expect(result.applied).toHaveLength(3);
    for (const entry of result.applied) {
      expect(entry.change).not.toBeNull();
      expect(entry.change!.status).toBe("propagating");
    }

    const records = vendor.accounts.get("t1")!.zones.get("acme.dev")!.records;
    const contents = [...records.values()].map((record) => record.content);
    expect(contents).toContain("v=spf1 include:_spf.google.com ~all");
    expect(contents).toContain("v=DKIM1; k=rsa; p=MIIBIjANBgkq");
    expect(contents).toContain("v=DMARC1; p=quarantine; rua=mailto:dmarc@acme.dev");

    const events = engine.audit.list({});
    const wizardEvent = events.find(
      (event) => event.action === "dns.wizard.email_setup",
    )!;
    expect(wizardEvent.note).toBe("acme.dev");
    expect(
      events.filter((event) => event.action === "dns.record.create"),
    ).toHaveLength(3);
  });

  it("applying twice is a plan full of noops — no duplicate records, no writes", async () => {
    const { engine, project, auth, vendor, zone } = await wizardSetup();
    await engine.wizards.applyEmailSetup(auth, project.id, fullInput(zone.zone.urn));
    const before = vendor.accounts.get("t1")!.zones.get("acme.dev")!.records.size;

    const again = await engine.wizards.applyEmailSetup(
      auth,
      project.id,
      fullInput(zone.zone.urn),
    );
    expect(again.applied.every((entry) => entry.change === null)).toBe(true);
    expect(again.plan.steps.every((step) => step.action === "noop")).toBe(true);
    expect(vendor.accounts.get("t1")!.zones.get("acme.dev")!.records.size).toBe(
      before,
    );
  });

  it("the wizard catalog says whether dns is bound", async () => {
    const { engine, project, auth } = await wizardSetup();
    const wizards = await engine.wizards.list(auth, project.id);
    expect(wizards).toEqual([
      expect.objectContaining({ id: "email_setup", available: true }),
    ]);
  });
});
