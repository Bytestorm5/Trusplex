import { describe, expect, it } from "vitest";
import { tlsCertificateCoreSchema } from "./schema.js";

const valid = {
  host: "api.example.com",
  port: 443,
  subject: "api.example.com",
  issuer: "Let's Encrypt",
  altNames: ["api.example.com"],
  notBefore: "2026-06-01T00:00:00Z",
  notAfter: "2026-08-30T00:00:00Z",
  chainTrusted: true,
  trustError: null,
  checkedAt: "2026-08-17T12:00:00Z",
};

describe("tls certificate core schema", () => {
  it("accepts a complete observation", () => {
    expect(tlsCertificateCoreSchema.parse(valid)).toEqual(valid);
  });

  it("requires the observation to carry its validity window", () => {
    expect(() =>
      tlsCertificateCoreSchema.parse({ ...valid, notAfter: "" }),
    ).toThrow();
  });

  it("requires the source to have been asked at a time", () => {
    expect(() =>
      tlsCertificateCoreSchema.parse({ ...valid, checkedAt: "" }),
    ).toThrow();
  });
});
