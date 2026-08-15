import { describe, expect, it } from "vitest";
import { asCapability } from "@trusplex/kernel";
import gitRemote, { gitRemoteManifest } from "../src/index.js";
import { FakeGitServer } from "./fake-server.js";
import { makeCtx } from "./support.js";

describe("git-remote manifest", () => {
  it("declares snake_case capabilities and no undeclared extensions", () => {
    for (const capability of gitRemoteManifest.capabilities) {
      expect(asCapability(capability)).toBe(capability);
    }
    expect(Object.keys(gitRemoteManifest.extensions)).toEqual([
      ...gitRemoteManifest.capabilities,
    ]);
  });

  it("marks the credential optional without becoming in-house (ADR-0009)", () => {
    // `["none"]` alone would make it engine infrastructure; `none` among
    // others means the credential is optional.
    expect(gitRemoteManifest.credentialKinds).toContain("none");
    expect(gitRemoteManifest.credentialKinds.length).toBeGreaterThan(1);
  });

  it("declares the remote list the setup form must collect", () => {
    const remotes = (gitRemoteManifest.configFields ?? []).find(
      (field) => field.key === "remotes",
    );
    expect(remotes?.kind).toBe("multiline_list");
    expect(remotes?.required).toBe(true);
  });

  it("instance implements exactly the declared capabilities", async () => {
    const server = new FakeGitServer();
    const instance = gitRemote.create(
      makeCtx({ accountId: "acct_x", fetch: server.fetch, config: { remotes: "" } }),
    );
    for (const capability of gitRemoteManifest.capabilities) {
      expect(instance.capability(capability)).not.toBeNull();
      expect((await instance.declare(capability)).capability).toBe(capability);
    }
    expect(instance.capability(asCapability("dns"))).toBeNull();
    // No remotes configured is not an error — it is a connection with
    // nothing named yet, and identify() says so honestly.
    expect(await instance.identify()).toBeNull();
  });
});
