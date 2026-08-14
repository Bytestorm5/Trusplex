/**
 * Manifest validation (spec §10): every declared extension has a JSON
 * Schema and a portability annotation; capability ids are snake_case; the
 * manifest and the instance agree about what is implemented.
 */

import { describe, expect, it } from "vitest";
import { asCapability } from "@trusplex/kernel";
import cloudflare, { cloudflareManifest } from "../src/index.js";
import { FakeCloudflare, loadDataset } from "./fake-cloudflare.js";
import { makeCtx } from "./support.js";

describe("cloudflare manifest", () => {
  it("declares snake_case capabilities and valid extensions", () => {
    for (const capability of cloudflareManifest.capabilities) {
      // asCapability throws on anything that is not lowercase snake_case.
      expect(asCapability(capability)).toBe(capability);
    }
    for (const [capability, extensions] of Object.entries(
      cloudflareManifest.extensions,
    )) {
      expect(cloudflareManifest.capabilities).toContain(capability);
      for (const extension of extensions) {
        expect(extension.key).toMatch(/^ext\.cloudflare\.[a-z][a-z0-9_]*$/);
        expect(extension.description.length).toBeGreaterThan(0);
        expect(Object.keys(extension.schema).length).toBeGreaterThan(0);
        expect(["standard", "common", "proprietary"]).toContain(
          extension.portability,
        );
      }
    }
  });

  it("instance implements exactly the declared capabilities", async () => {
    const fake = new FakeCloudflare();
    fake.addToken("t", loadDataset("acme"));
    const instance = cloudflare.create(
      makeCtx({ accountId: "acct_x", token: "t", fetch: fake.fetch }),
    );
    for (const capability of cloudflareManifest.capabilities) {
      expect(instance.capability(capability)).not.toBeNull();
      const declaration = await instance.declare(capability);
      expect(declaration.capability).toBe(capability);
    }
    expect(instance.capability(asCapability("object_storage"))).toBeNull();
  });
});
