/**
 * Manifest validation (spec §10): every declared extension has a JSON
 * Schema and a portability annotation; capability ids are snake_case; the
 * manifest and the instance agree about what is implemented; and the smart
 * credential guide promises exactly what it can build — the developer
 * portal plus instructions, honestly unprefilled.
 */

import { describe, expect, it } from "vitest";
import { TRADEMARK_SEARCH } from "@trusplex/capability-trademark-search";
import { asCapability } from "@trusplex/kernel";
import euipo, { euipoManifest } from "../src/index.js";
import { FakeEuipo, trademark } from "./fake-euipo.js";
import { makeCtx } from "./support.js";

describe("euipo manifest", () => {
  it("declares snake_case capabilities and valid extensions", () => {
    for (const capability of euipoManifest.capabilities) {
      expect(asCapability(capability)).toBe(capability);
    }
    for (const [capability, extensions] of Object.entries(
      euipoManifest.extensions,
    )) {
      expect(euipoManifest.capabilities).toContain(capability);
      for (const extension of extensions) {
        expect(extension.key).toMatch(/^ext\.euipo\.[a-z][a-z0-9_]*$/);
        expect(extension.description.length).toBeGreaterThan(0);
        expect(Object.keys(extension.schema).length).toBeGreaterThan(0);
        expect(["standard", "common", "proprietary"]).toContain(
          extension.portability,
        );
      }
    }
  });

  it("is a Connection, not in-house infrastructure (ADR-0009)", () => {
    expect(euipoManifest.credentialKinds).not.toContain("none");
    expect(euipoManifest.catalog?.description.length ?? 0).toBeGreaterThan(0);
  });

  it("speaks the vendor's credential vocabulary", () => {
    // The portal issues a Client ID and Client Secret; the form must say
    // what the vendor says, not "key id"/"secret" generically.
    expect(euipoManifest.credentialKinds).toEqual(["key_pair"]);
    expect(euipoManifest.credentialLabels?.keyId).toBe("Client ID");
    expect(euipoManifest.credentialLabels?.secret).toBe("Client secret");
  });

  it("links to the developer portal, honestly unprefilled", () => {
    const link = euipoManifest.credentialSetup?.createCredentialUrl?.([
      TRADEMARK_SEARCH,
    ]);
    expect(link).not.toBeNull();
    expect(link!.url).toBe("https://dev.euipo.europa.eu/");
    // The Apps section only exists behind sign-in — claiming a prefilled
    // deep link would be the UI promising more than the manifest can build.
    expect(link!.prefilled).toBe(false);
    expect(link!.note).toMatch(/Trademark Search/);
  });

  it("builds no link for capabilities it does not implement", () => {
    const link = euipoManifest.credentialSetup?.createCredentialUrl?.([
      asCapability("dns"),
    ]);
    expect(link).toBeNull();
  });

  it("instance implements exactly the declared capabilities", async () => {
    const fake = new FakeEuipo();
    fake.addApp("app-x", { secret: "s", trademarks: [trademark("X")] });
    const instance = euipo.create(
      makeCtx({
        accountId: "acct_x",
        clientId: "app-x",
        secret: "s",
        fetch: fake.fetch,
      }),
    );
    for (const capability of euipoManifest.capabilities) {
      expect(instance.capability(capability)).not.toBeNull();
      expect((await instance.declare(capability)).capability).toBe(capability);
    }
    expect(instance.capability(asCapability("dns"))).toBeNull();
    await expect(instance.declare(asCapability("dns"))).rejects.toThrow(
      /does not implement/,
    );
  });

  it("declares the config a sandbox connection needs", () => {
    const keys = (euipoManifest.configFields ?? []).map((field) => field.key);
    expect(keys).toContain("apiBaseUrl");
    expect(keys).toContain("authBaseUrl");
  });
});
