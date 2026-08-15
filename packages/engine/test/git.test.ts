/**
 * Projects come from repositories, and repositories come from Git
 * connections. The load-bearing claim under test is the key: a project is
 * `<connection>/<repository>`, so the same repository path reached through
 * two connections produces two projects rather than a collision.
 */

import { describe, expect, it } from "vitest";
import { ValidationError } from "@trusplex/kernel";
import { GIT_TRANSPORT } from "@trusplex/capability-git-transport";
import github from "@trusplex/connector-github";
import { makeEngine } from "./support.js";
import { FakeGitHost } from "./fake-git-host.js";

async function twoGitConnections() {
  const host = new FakeGitHost();
  host.addToken("token-personal", {
    user: { id: 1, login: "bytestorm5" },
    repositories: ["Bytestorm5/Trusplex", "Bytestorm5/alfiz"],
  });
  host.addToken("token-client", {
    user: { id: 2, login: "acme-ops" },
    repositories: ["Bytestorm5/Trusplex"],
  });
  const { engine } = await makeEngine({ fetch: host.fetch, connectors: [github] });
  const admin = engine.auth.users.byUsername("admin")!;
  const auth = { kind: "user", userId: admin.id } as const;

  const personal = await engine.accounts.add({
    connectorId: github.id,
    label: "GitHub — personal",
    credentials: { kind: "api_token", token: "token-personal" },
  });
  const client = await engine.accounts.add({
    connectorId: github.id,
    label: "GitHub — Acme",
    credentials: { kind: "api_token", token: "token-client" },
  });
  return { engine, auth, personal: personal.account, client: client.account };
}

describe("git connections and repository-backed projects", () => {
  it("assigns each connection a distinct key, prefilled from the connector", async () => {
    const { personal, client } = await twoGitConnections();
    expect(personal.slug).toBe("GitHub1");
    expect(client.slug).toBe("GitHub2");
    expect(personal.enabledCapabilities).toContain(GIT_TRANSPORT);
  });

  it("lists repositories per connection, reporting failures rather than emptiness", async () => {
    const { engine, auth, personal } = await twoGitConnections();
    const listings = await engine.git.listRepositories(auth);
    expect(listings).toHaveLength(2);
    const mine = listings.find((l) => l.connection.accountId === personal.id)!;
    expect(mine.error).toBeNull();
    expect(mine.repositories.map((r) => r.core.fullName)).toEqual([
      "Bytestorm5/Trusplex",
      "Bytestorm5/alfiz",
    ]);

    // A connection whose credential stops working says so.
    await engine.accounts.setStatus(personal.id, "auth_failed");
    const after = await engine.git.listRepositories(auth, { accountId: personal.id });
    expect(after[0]!.error).toMatch(/auth_failed/);
    expect(after[0]!.repositories).toEqual([]);
  });

  it("keys projects by connection, so one repository path can be two projects", async () => {
    const { engine, auth, personal, client } = await twoGitConnections();
    const [mine] = await engine.git.importRepositories(auth, {
      accountId: personal.id,
      fullNames: ["Bytestorm5/Trusplex"],
    });
    const [theirs] = await engine.git.importRepositories(auth, {
      accountId: client.id,
      fullNames: ["Bytestorm5/Trusplex"],
    });

    expect(mine!.project.key).toBe("GitHub1/Bytestorm5/Trusplex");
    expect(theirs!.project.key).toBe("GitHub2/Bytestorm5/Trusplex");
    expect(mine!.project.id).not.toBe(theirs!.project.id);
    expect(mine!.project.name).toBe("Trusplex");
    // The source names the account it came through — by URN, not by path.
    expect(mine!.project.source?.accountId).toBe(personal.id);
    expect(mine!.project.source?.urn).toContain(personal.id);
    expect(mine!.project.source?.defaultBranch).toBe("main");
  });

  it("is idempotent: importing the same repository twice changes nothing", async () => {
    const { engine, auth, personal } = await twoGitConnections();
    const first = await engine.git.importRepositories(auth, {
      accountId: personal.id,
      fullNames: ["Bytestorm5/alfiz"],
    });
    const second = await engine.git.importRepositories(auth, {
      accountId: personal.id,
      fullNames: ["Bytestorm5/alfiz"],
    });
    expect(first[0]!.alreadyImported).toBe(false);
    expect(second[0]!.alreadyImported).toBe(true);
    expect(second[0]!.project.id).toBe(first[0]!.project.id);
    expect(engine.bindings.repositoryProjects()).toHaveLength(1);
  });

  it("refuses to import a repository the connection cannot reach", async () => {
    const { engine, auth, client } = await twoGitConnections();
    await expect(
      engine.git.importRepositories(auth, {
        accountId: client.id,
        fullNames: ["Bytestorm5/alfiz"],
      }),
    ).rejects.toThrow(/cannot reach/);
  });

  it("audits an import with the account, connector, capability and URN", async () => {
    const { engine, auth, personal } = await twoGitConnections();
    await engine.git.importRepositories(auth, {
      accountId: personal.id,
      fullNames: ["Bytestorm5/Trusplex"],
    });
    const event = engine.audit.list({ limit: 5 }).find((e) => e.action === "project.import")!;
    expect(event.accountId).toBe(personal.id);
    expect(event.connectorId).toBe("github");
    expect(event.capability).toBe(GIT_TRANSPORT);
    expect(event.urn).toContain("git_transport");
    expect(event.actor).toMatch(/^user:/);
  });

  it("reads refs over the wire protocol for an imported project", async () => {
    const { engine, auth, personal } = await twoGitConnections();
    const [imported] = await engine.git.importRepositories(auth, {
      accountId: personal.id,
      fullNames: ["Bytestorm5/Trusplex"],
    });
    const refs = await engine.git.listRefs(auth, imported!.project.id);
    expect(refs.map((ref) => ref.shortName)).toContain("main");
    expect(refs.every((ref) => /^[0-9a-f]{40}$/.test(ref.oid))).toBe(true);
  });

  it("removes a project without touching the repository, and keeps the workspace project", async () => {
    const { engine, auth, personal } = await twoGitConnections();
    const [imported] = await engine.git.importRepositories(auth, {
      accountId: personal.id,
      fullNames: ["Bytestorm5/Trusplex"],
    });
    await engine.git.removeProject(auth, imported!.project.id);
    expect(engine.bindings.repositoryProjects()).toHaveLength(0);

    // The sourceless workspace project is what bindings hang off; deleting
    // it would strand every connection.
    await expect(
      engine.git.removeProject(auth, engine.defaultProject().id),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
