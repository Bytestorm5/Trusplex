/**
 * Manifest validation (spec §10): every declared extension has a JSON
 * Schema and a portability annotation; capability ids are snake_case; the
 * manifest and the instance agree about what is implemented; and the smart
 * credential link promises exactly what it can build — the right page,
 * honestly unprefilled.
 */

import { describe, expect, it } from "vitest";
import { TRADEMARK_SEARCH } from "@trusplex/capability-trademark-search";
import { asCapability } from "@trusplex/kernel";
import uspto, { usptoManifest } from "../src/index.js";
import { FakeUspto, mark } from "./fake-uspto.js";
import { makeCtx } from "./support.js";

describe("uspto manifest", () => {
  it("declares snake_case capabilities and valid extensions", () => {
    for (const capability of usptoManifest.capabilities) {
      expect(asCapability(capability)).toBe(capability);
    }
    for (const [capability, extensions] of Object.entries(
      usptoManifest.extensions,
    )) {
      expect(usptoManifest.capabilities).toContain(capability);
      for (const extension of extensions) {
        expect(extension.key).toMatch(/^ext\.uspto\.[a-z][a-z0-9_]*$/);
        expect(extension.description.length).toBeGreaterThan(0);
        expect(Object.keys(extension.schema).length).toBeGreaterThan(0);
        expect(["standard", "common", "proprietary"]).toContain(
          extension.portability,
        );
      }
    }
  });

  it("is a Connection, not in-house infrastructure (ADR-0009)", () => {
    expect(usptoManifest.credentialKinds).not.toContain("none");
    expect(usptoManifest.catalog?.description.length ?? 0).toBeGreaterThan(0);
  });

  it("links straight to the USPTO API key manager, honestly unprefilled", () => {
    const link = usptoManifest.credentialSetup?.createCredentialUrl?.([
      TRADEMARK_SEARCH,
    ]);
    expect(link).not.toBeNull();
    expect(link!.url).toBe("https://account.uspto.gov/api-manager/");
    // The key manager takes no querystring — claiming prefill would be the
    // UI promising more than the manifest can build.
    expect(link!.prefilled).toBe(false);
    expect(link!.note?.length ?? 0).toBeGreaterThan(0);
  });

  it("builds no link for capabilities it does not implement", () => {
    const link = usptoManifest.credentialSetup?.createCredentialUrl?.([
      asCapability("dns"),
    ]);
    expect(link).toBeNull();
  });

  it("instance implements exactly the declared capabilities", async () => {
    const fake = new FakeUspto();
    fake.addKey("k", { marks: [mark("X")] });
    const instance = uspto.create(
      makeCtx({ accountId: "acct_x", token: "k", fetch: fake.fetch }),
    );
    for (const capability of usptoManifest.capabilities) {
      expect(instance.capability(capability)).not.toBeNull();
      expect((await instance.declare(capability)).capability).toBe(capability);
    }
    expect(instance.capability(asCapability("dns"))).toBeNull();
    await expect(instance.declare(asCapability("dns"))).rejects.toThrow(
      /does not implement/,
    );
  });

  it("declares the config both USPTO endpoints need", () => {
    const keys = (usptoManifest.configFields ?? []).map((field) => field.key);
    expect(keys).toContain("gatewayBaseUrl");
    expect(keys).toContain("searchBaseUrl");
  });
});
