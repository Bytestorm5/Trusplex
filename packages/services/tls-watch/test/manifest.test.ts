import { describe, expect, it } from "vitest";
import { asCapability } from "@trusplex/kernel";
import { TLS_CERTIFICATE } from "@trusplex/capability-tls-certificate";
import { createTlsWatchService, tlsWatchManifest } from "../src/index.js";
import { FakeProbe, makeCtx } from "./fake-probe.js";

describe("tls watch manifest", () => {
  it("declares snake_case capabilities and no undeclared extensions", () => {
    for (const capability of tlsWatchManifest.capabilities) {
      expect(capability).toMatch(/^[a-z][a-z0-9_]*$/);
    }
    for (const declarations of Object.values(tlsWatchManifest.extensions)) {
      for (const declaration of declarations) {
        expect(declaration.key).toMatch(/^ext\.trusplex-tls\.[a-z][a-z0-9_]*$/);
        expect(declaration.description.length).toBeGreaterThan(0);
        expect(Object.keys(declaration.schema).length).toBeGreaterThan(0);
        expect(["standard", "common", "proprietary"]).toContain(
          declaration.portability,
        );
      }
    }
  });

  it("is in-house infrastructure, never a Connection (ADR-0009 reverse rule)", () => {
    expect(tlsWatchManifest.credentialKinds).toEqual(["none"]);
    expect(tlsWatchManifest.catalog?.builtIn).toBe(true);
  });

  it("the instance implements exactly the declared capabilities", async () => {
    const instance = createTlsWatchService(new FakeProbe()).create(
      makeCtx({ accountId: "acct_tls_manifest" }),
    );
    expect(instance.capability(TLS_CERTIFICATE)).not.toBeNull();
    expect(instance.capability(asCapability("dns"))).toBeNull();
    await expect(instance.identify()).resolves.toBeNull();
  });
});
