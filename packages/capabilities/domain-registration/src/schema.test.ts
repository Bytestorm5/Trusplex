import { describe, expect, it } from "vitest";
import {
  domainAvailabilityCoreSchema,
  registeredDomainCoreSchema,
  registrationRequestSchema,
} from "./schema.js";

describe("domain_registration core schemas", () => {
  it("lowercases domains", () => {
    const parsed = registeredDomainCoreSchema.parse({
      domain: "Example.COM",
      status: "active",
      expiresAt: null,
      autoRenew: null,
      locked: null,
      nameservers: [],
    });
    expect(parsed.domain).toBe("example.com");
  });

  it("availability tolerates unknown answers", () => {
    const parsed = domainAvailabilityCoreSchema.parse({
      domain: "example.dev",
      available: null,
      premium: null,
      price: null,
      currency: null,
    });
    expect(parsed.available).toBeNull();
  });

  it("registration request defaults years and autoRenew", () => {
    const parsed = registrationRequestSchema.parse({ domain: "example.dev" });
    expect(parsed.years).toBe(1);
    expect(parsed.autoRenew).toBe(true);
  });

  it("rejects bare labels and invalid TLDs", () => {
    expect(() => registrationRequestSchema.parse({ domain: "nodots" })).toThrow();
    expect(() => registrationRequestSchema.parse({ domain: "x.123" })).toThrow();
  });
});
