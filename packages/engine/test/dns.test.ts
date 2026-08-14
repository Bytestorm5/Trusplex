import { describe, expect, it } from "vitest";
import { AmbiguousTargetError, ConflictError } from "@trusplex/kernel";
import { DNS } from "@trusplex/capability-dns";
import { makeEngine } from "./support.js";
import { FakeVendor, makeVendorAccount } from "./fake-connector.js";

/** Boots an engine with two fake-vendor accounts both holding example.com. */
async function twoAccountSetup() {
  const vendor = new FakeVendor();
  vendor.accounts.set("token-acme", makeVendorAccount("fp-acme", ["example.com", "acme.dev"]));
  vendor.accounts.set("token-personal", makeVendorAccount("fp-personal", ["example.com"]));
  const { engine } = await makeEngine({ vendor });
  const project = engine.defaultProject();
  const admin = engine.auth.users.byUsername("admin")!;
  const auth = { kind: "user", userId: admin.id } as const;

  const a = await engine.accounts.add({
    connectorId: vendor.connector().id,
    label: "Fake — Acme Corp",
    credentials: { kind: "api_token", token: "token-acme" },
  });
  const b = await engine.accounts.add({
    connectorId: vendor.connector().id,
    label: "Fake — personal",
    credentials: { kind: "api_token", token: "token-personal" },
  });
  await engine.bindings.bind({
    projectId: project.id,
    capability: DNS,
    accountId: a.account.id,
    isDefault: true,
  });
  await engine.bindings.bind({
    projectId: project.id,
    capability: DNS,
    accountId: b.account.id,
  });
  return { engine, project, auth, a: a.account, b: b.account, vendor };
}

describe("multi-account DNS routing (spec §8.6, §12 acceptance)", () => {
  it("lists zones across both accounts, labelled by account", async () => {
    const { engine, project, auth } = await twoAccountSetup();
    const zones = await engine.dns.listZones(auth, project.id);
    const apexHolders = zones.filter((z) => z.zone.core.name === "example.com");
    expect(apexHolders).toHaveLength(2);
    expect(new Set(apexHolders.map((z) => z.account.label))).toEqual(
      new Set(["Fake — Acme Corp", "Fake — personal"]),
    );
  });

  it("a natural-key zone lookup held by both accounts is a hard error", async () => {
    const { engine, project, auth } = await twoAccountSetup();
    await expect(
      engine.dns.findZone(auth, project.id, "example.com"),
    ).rejects.toBeInstanceOf(AmbiguousTargetError);
    // ...and the error names both candidates rather than preferring the default.
    try {
      await engine.dns.findZone(auth, project.id, "example.com");
    } catch (error) {
      expect((error as AmbiguousTargetError).candidates).toHaveLength(2);
    }
  });

  it("an explicit account resolves; a uniquely-held zone resolves naturally", async () => {
    const { engine, project, auth, b } = await twoAccountSetup();
    const viaExplicit = await engine.dns.findZone(
      auth,
      project.id,
      "example.com",
      b.id,
    );
    expect(viaExplicit.account.id).toBe(b.id);
    const unique = await engine.dns.findZone(auth, project.id, "acme.dev");
    expect(unique.account.label).toBe("Fake — Acme Corp");
  });
});

describe("the DNS edit path", () => {
  it("passes edits through, audits with a diff, and tracks propagation", async () => {
    const { engine, project, auth, b } = await twoAccountSetup();
    const zone = await engine.dns.findZone(auth, project.id, "example.com", b.id);

    const { resource, change } = await engine.dns.requestEdit(auth, project.id, {
      kind: "create",
      zone: zone.zone.urn,
      input: { name: "api.example.com", type: "A", content: "203.0.113.9", ttl: 300 },
    });
    expect(resource?.core.content).toBe("203.0.113.9");
    expect(change.status).toBe("propagating");

    // The write landed in the right account and nowhere else.
    const records = await engine.dns.listRecords(auth, zone.zone.urn);
    expect(records.some((r) => r.core.name === "api.example.com")).toBe(true);

    // Audit carries actor, account, connector, urn, and the diff (spec §8.8).
    const audit = engine.audit.list();
    const event = audit.find((e) => e.action === "dns.record.create");
    expect(event).toBeDefined();
    expect(event!.accountId).toBe(b.id);
    expect(event!.connectorId).toBe("fakevendor");
    expect(event!.diff?.after).toMatchObject({ name: "api.example.com" });

    // Update produces before+after.
    await engine.dns.requestEdit(auth, project.id, {
      kind: "update",
      record: resource!.urn,
      patch: { content: "203.0.113.10" },
    });
    const updateEvent = engine.audit
      .list()
      .find((e) => e.action === "dns.record.update");
    expect(updateEvent!.diff?.before).toMatchObject({ content: "203.0.113.9" });
    expect(updateEvent!.diff?.after).toMatchObject({ content: "203.0.113.10" });
  });

  it("delete requires the destructive permission", async () => {
    const { engine, project, auth, b } = await twoAccountSetup();
    const zone = await engine.dns.findZone(auth, project.id, "example.com", b.id);
    const { resource } = await engine.dns.requestEdit(auth, project.id, {
      kind: "create",
      zone: zone.zone.urn,
      input: { name: "tmp.example.com", type: "TXT", content: "x" },
    });

    const viewer = await engine.auth.users.create({
      username: "viewer",
      password: "password123",
    });
    await engine.auth.grantRole(viewer.id, engine.auth.roles().viewer);
    await expect(
      engine.dns.requestEdit({ kind: "user", userId: viewer.id }, project.id, {
        kind: "delete",
        record: resource!.urn,
      }),
    ).rejects.toThrow(/lacks trusplex.dns.delete/);
  });
});

describe("propagation tracking", () => {
  it("confirms a change once resolvers agree, via the job runner", async () => {
    const vendor = new FakeVendor();
    vendor.accounts.set("t", makeVendorAccount("fp", ["example.com"]));
    // DoH fake: answers the expected record on both resolvers.
    const dohFetch = async (input: string | URL | Request) => {
      const url = new URL(String(input));
      const name = url.searchParams.get("name") ?? "";
      const type = url.searchParams.get("type") ?? "A";
      if (name === "www.example.com" && type === "A") {
        return new Response(
          JSON.stringify({
            Status: 0,
            Answer: [{ name: "www.example.com", type: 1, data: "203.0.113.5" }],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ Status: 3 }), { status: 200 });
    };
    const { engine } = await makeEngine({ vendor, fetch: dohFetch });
    const project = engine.defaultProject();
    const admin = engine.auth.users.byUsername("admin")!;
    const auth = { kind: "user", userId: admin.id } as const;
    const { account } = await engine.accounts.add({
      connectorId: "fakevendor" as never,
      label: "Fake",
      credentials: { kind: "api_token", token: "t" },
    });
    await engine.bindings.bind({
      projectId: project.id,
      capability: DNS,
      accountId: account.id,
      isDefault: true,
    });
    const zone = await engine.dns.findZone(auth, project.id, "example.com");
    const { change } = await engine.dns.requestEdit(auth, project.id, {
      kind: "create",
      zone: zone.zone.urn,
      input: { name: "www.example.com", type: "A", content: "203.0.113.5" },
    });

    // Not due yet → nothing checked; due → confirmed.
    const later = new Date(Date.now() + 10_000);
    const result = await engine.jobs.tick(later);
    expect(result.checked).toBe(1);
    expect(result.pending).toBe(0);
    expect(engine.dns.getChange(change.id).status).toBe("confirmed");

    // Heartbeat idempotency (ADR-0008): overlapping ticks coalesce, and a
    // follow-up tick with nothing due does no work.
    const [a, b] = await Promise.all([
      engine.jobs.tick(later),
      engine.jobs.tick(later),
    ]);
    expect(a).toEqual(b);
    expect((await engine.jobs.tick(later)).checked).toBe(0);
    expect(engine.dns.getChange(change.id).status).toBe("confirmed");
  });
});

describe("credential lifecycle", () => {
  it("detects a credential swap on rotation and requires confirmation", async () => {
    const { engine, vendor, a } = await twoAccountSetup();
    // The "rotated" token belongs to a DIFFERENT vendor-side account.
    vendor.accounts.set("token-other", makeVendorAccount("fp-other", ["other.com"]));
    await expect(
      engine.accounts.rotateCredentials(a.id, {
        kind: "api_token",
        token: "token-other",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(engine.accounts.get(a.id).status).toBe("degraded");

    // Explicit confirmation accepts the swap and reactivates.
    const updated = await engine.accounts.rotateCredentials(
      a.id,
      { kind: "api_token", token: "token-other" },
      { confirmSwap: true },
    );
    expect(updated.fingerprint).toBe("fp-other");
    expect(updated.status).toBe("active");
  });

  it("warns (not blocks) when adding a duplicate fingerprint (spec §8.4)", async () => {
    const { engine, vendor } = await twoAccountSetup();
    vendor.accounts.set("token-acme-again", vendor.accounts.get("token-acme")!);
    const result = await engine.accounts.add({
      connectorId: "fakevendor" as never,
      label: "Fake — Acme added twice",
      credentials: { kind: "api_token", token: "token-acme-again" },
    });
    expect(result.duplicateOf.length).toBeGreaterThan(0);
    expect(result.account.status).toBe("active");
  });
});
