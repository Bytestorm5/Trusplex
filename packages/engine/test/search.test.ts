import { describe, expect, it } from "vitest";
import { UnsupportedError, type FetchLike } from "@trusplex/kernel";
import { DOMAIN_REGISTRATION } from "@trusplex/capability-domain-registration";
import { TRADEMARK_SEARCH } from "@trusplex/capability-trademark-search";
import { makeEngine } from "./support.js";
import { FakeVendor, makeVendorAccount } from "./fake-connector.js";

/**
 * Search world: the in-house service answers RDAP/DoH (via the fake
 * registry fetch below), one registrar account can register, one cannot.
 */
function fakeSearchNetworkFetch(): FetchLike {
  return async (input) => {
    const url = new URL(String(input));
    if (url.hostname === "data.iana.org") {
      return new Response(
        JSON.stringify({
          services: [[["com", "dev"], ["https://rdap.test/"]]],
        }),
        { status: 200 },
      );
    }
    if (url.pathname.includes("/domain/")) {
      const name = url.pathname.split("/domain/")[1] ?? "";
      const registered = name === "taken.com";
      return registered
        ? new Response(JSON.stringify({ objectClassName: "domain" }), { status: 200 })
        : new Response(JSON.stringify({ errorCode: 404 }), { status: 404 });
    }
    if (url.pathname === "/dns-query") {
      const name = url.searchParams.get("name");
      const has = name === "taken.com";
      return new Response(
        JSON.stringify({
          Status: has ? 0 : 3,
          ...(has
            ? { Answer: [{ name: "taken.com", type: 1, data: "203.0.113.1" }] }
            : {}),
        }),
        { status: 200 },
      );
    }
    return new Response("{}", { status: 599 });
  };
}

async function searchSetup() {
  const vendor = new FakeVendor();
  const registrarCan = makeVendorAccount("fp-can", [], { supportsRegistration: true });
  registrarCan.availableDomains.add("taken.dev");
  const registrarCannot = makeVendorAccount("fp-cannot", []);
  vendor.accounts.set("token-can", registrarCan);
  vendor.accounts.set("token-cannot", registrarCannot);

  const { engine } = await makeEngine({ vendor, fetch: fakeSearchNetworkFetch() });
  const project = engine.defaultProject();
  const admin = engine.auth.users.byUsername("admin")!;
  const auth = { kind: "user", userId: admin.id } as const;

  const can = await engine.accounts.add({
    connectorId: "fakevendor" as never,
    label: "Registrar that can register",
    credentials: { kind: "api_token", token: "token-can" },
  });
  const cannot = await engine.accounts.add({
    connectorId: "fakevendor" as never,
    label: "Registrar that cannot register",
    credentials: { kind: "api_token", token: "token-cannot" },
  });
  for (const account of [can.account, cannot.account]) {
    await engine.bindings.bind({
      projectId: project.id,
      capability: DOMAIN_REGISTRATION,
      accountId: account.id,
    });
  }
  return { engine, project, auth, can: can.account, cannot: cannot.account };
}

describe("domain search orchestration", () => {
  it("merges in-house signals with registrar availability per account", async () => {
    const { engine, project, auth } = await searchSetup();
    const report = await engine.search.search(auth, project.id, {
      base: "taken",
      tlds: ["com", "dev"],
      variants: false,
      limit: 4,
    });

    const takenCom = report.candidates.find((c) => c.candidate.domain === "taken.com");
    expect(takenCom?.verdict).toBe("registered");
    expect(takenCom?.rdap?.core.confidence).toBe("authoritative");

    const takenDev = report.candidates.find((c) => c.candidate.domain === "taken.dev");
    expect(takenDev?.verdict).toBe("available");
    // Both bound registrar accounts answered availability (both declare the check).
    expect(takenDev?.registrar).toHaveLength(2);

    // Only the capable account is offered for registration.
    expect(report.registrarsWithRegistration).toHaveLength(1);
    expect(report.registrarsWithRegistration[0]!.label).toBe(
      "Registrar that can register",
    );

    // No trademark_search Connection bound → an honest null, never a
    // fabricated verdict.
    expect(report.trademark).toBeNull();
    expect(report.trademarkSource).toBeNull();
  });

  it("registers from the chosen connection and audits it", async () => {
    const { engine, project, auth, can } = await searchSetup();
    const registered = await engine.search.register(auth, project.id, {
      domain: "taken.dev",
      accountId: can.id,
    });
    expect(registered.core.domain).toBe("taken.dev");
    expect(registered.core.status).toBe("active");
    const event = engine.audit.list().find((e) => e.action === "domains.register");
    expect(event?.accountId).toBe(can.id);
  });

  it("refuses to register through an account whose declaration omits it", async () => {
    const { engine, project, auth, cannot } = await searchSetup();
    await expect(
      engine.search.register(auth, project.id, {
        domain: "taken.dev",
        accountId: cannot.id,
      }),
    ).rejects.toBeInstanceOf(UnsupportedError);
  });

  it("screens trademarks through a bound trademark_search connection", async () => {
    const { engine, project, auth } = await searchSetup();
    const vendorAccount = makeVendorAccount("fp-tm", [], {
      trademarkHits: ["encumbered"],
    });
    const vendor2 = engine.registry.get("fakevendor" as never);
    void vendor2; // registry already holds the connector; add a token for it
    // Reach into the same FakeVendor instance via a fresh token.
    // (searchSetup's vendor is closed over; simplest is a new engine here.)
    const vendor = new FakeVendor();
    vendor.accounts.set("token-tm", vendorAccount);
    const fresh = await makeEngine({ vendor, fetch: fakeSearchNetworkFetch() });
    const project2 = fresh.engine.defaultProject();
    const admin2 = fresh.engine.auth.users.byUsername("admin")!;
    const auth2 = { kind: "user", userId: admin2.id } as const;
    const { account } = await fresh.engine.accounts.add({
      connectorId: "fakevendor" as never,
      label: "Fake trademark register",
      credentials: { kind: "api_token", token: "token-tm" },
    });
    await fresh.engine.bindings.bind({
      projectId: project2.id,
      capability: TRADEMARK_SEARCH,
      accountId: account.id,
    });

    const encumbered = await fresh.engine.search.search(auth2, project2.id, {
      base: "encumbered",
      tlds: ["com"],
      variants: false,
      limit: 2,
    });
    expect(encumbered.trademarkSource?.label).toBe("Fake trademark register");
    expect(encumbered.trademark?.core.status).toBe("hits");

    const clear = await fresh.engine.search.search(auth2, project2.id, {
      base: "pristine",
      tlds: ["com"],
      variants: false,
      limit: 2,
    });
    expect(clear.trademark?.core.status).toBe("clear");

    void project; void auth; // original setup unused in this test
  });

  it("search is permission-gated", async () => {
    const { engine, project } = await searchSetup();
    const nobody = await engine.auth.users.create({
      username: "nobody",
      password: "password123",
    });
    await expect(
      engine.search.search({ kind: "user", userId: nobody.id }, project.id, {
        base: "x",
        tlds: [],
        variants: false,
        limit: 4,
      }),
    ).rejects.toThrow(/lacks trusplex.domains.search/);
  });
});
