/**
 * Manifest validation (spec §10) plus the ADR-0009 reverse-rule assertion:
 * `["none"]` alone marks this as in-house infrastructure — provisioned at
 * boot, never a Connection.
 */

import { describe, expect, it } from "vitest";
import { asCapability } from "@trusplex/kernel";
import statusWatchService, { statusWatchManifest } from "../src/index.js";
import { FakeStatusSources, makeCtx } from "./fake-status-sources.js";

describe("trusplex-status manifest", () => {
  it("declares snake_case capabilities and valid extensions", () => {
    for (const capability of statusWatchManifest.capabilities) {
      expect(asCapability(capability)).toBe(capability);
    }
    for (const [capability, extensions] of Object.entries(
      statusWatchManifest.extensions,
    )) {
      expect(statusWatchManifest.capabilities).toContain(capability);
      for (const extension of extensions) {
        expect(extension.key).toMatch(/^ext\.trusplex-status\.[a-z][a-z0-9_]*$/);
        expect(extension.description.length).toBeGreaterThan(0);
        expect(Object.keys(extension.schema).length).toBeGreaterThan(0);
        expect(["standard", "common", "proprietary"]).toContain(
          extension.portability,
        );
      }
    }
  });

  it("is in-house by the reverse rule: needs no key, never a Connection", () => {
    expect(statusWatchManifest.credentialKinds).toEqual(["none"]);
    expect(statusWatchManifest.catalog?.builtIn).toBe(true);
  });

  it("instance implements exactly the declared capabilities and no vendor identity", async () => {
    const instance = statusWatchService.create(
      makeCtx({ accountId: "acct_x", fetch: new FakeStatusSources().fetch }),
    );
    for (const capability of statusWatchManifest.capabilities) {
      expect(instance.capability(capability)).not.toBeNull();
      const declaration = await instance.declare(capability);
      expect(declaration.capability).toBe(capability);
    }
    expect(instance.capability(asCapability("dns"))).toBeNull();
    expect(await instance.identify()).toBeNull();
  });
});
