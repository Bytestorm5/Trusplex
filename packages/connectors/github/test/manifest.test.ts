/**
 * Manifest validation (spec §10): every declared extension has a JSON
 * Schema and a portability annotation; capability ids are snake_case; the
 * manifest and the instance agree about what is implemented.
 */

import { describe, expect, it } from "vitest";
import { GIT_TRANSPORT } from "@trusplex/capability-git-transport";
import { asCapability } from "@trusplex/kernel";
import github, { githubManifest } from "../src/index.js";
import { FakeGitHub, repository } from "./fake-github.js";
import { makeCtx } from "./support.js";

describe("github manifest", () => {
  it("declares snake_case capabilities and valid extensions", () => {
    for (const capability of githubManifest.capabilities) {
      expect(asCapability(capability)).toBe(capability);
    }
    for (const [capability, extensions] of Object.entries(
      githubManifest.extensions,
    )) {
      expect(githubManifest.capabilities).toContain(capability);
      for (const extension of extensions) {
        expect(extension.key).toMatch(/^ext\.github\.[a-z][a-z0-9_]*$/);
        expect(extension.description.length).toBeGreaterThan(0);
        expect(Object.keys(extension.schema).length).toBeGreaterThan(0);
        expect(["standard", "common", "proprietary"]).toContain(
          extension.portability,
        );
      }
    }
  });

  it("is a Connection, not in-house infrastructure (ADR-0009)", () => {
    expect(githubManifest.credentialKinds).not.toContain("none");
    expect(githubManifest.catalog?.description.length ?? 0).toBeGreaterThan(0);
  });

  it("builds a pre-scoped token link from the selected capabilities", () => {
    const link = githubManifest.credentialSetup?.createCredentialUrl?.(
      [GIT_TRANSPORT],
      { tokenName: "Trusplex — GitHub1" },
    );
    expect(link).not.toBeNull();
    const url = new URL(link!.url);
    expect(url.searchParams.get("scopes")).toContain("repo");
    expect(url.searchParams.get("description")).toBe("Trusplex — GitHub1");
    expect(link!.prefilled).toBe(true);
    // Fine-grained tokens have no prefill; the note must say so rather than
    // the UI implying more than the manifest can build.
    expect(link!.note).toMatch(/fine-grained/i);
  });

  it("instance implements exactly the declared capabilities", async () => {
    const fake = new FakeGitHub();
    fake.addToken("t", {
      user: { id: 9, login: "x" },
      repositories: [repository("x/y")],
    });
    const instance = github.create(
      makeCtx({ accountId: "acct_x", token: "t", fetch: fake.fetch }),
    );
    for (const capability of githubManifest.capabilities) {
      expect(instance.capability(capability)).not.toBeNull();
      expect((await instance.declare(capability)).capability).toBe(capability);
    }
    expect(instance.capability(asCapability("dns"))).toBeNull();
    await expect(instance.declare(asCapability("dns"))).rejects.toThrow(
      /does not implement/,
    );
  });

  it("declares the config a GitHub Enterprise Server connection needs", () => {
    const keys = (githubManifest.configFields ?? []).map((field) => field.key);
    expect(keys).toContain("apiBaseUrl");
    expect(keys).toContain("webBaseUrl");
  });
});
