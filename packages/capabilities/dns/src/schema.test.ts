import { describe, expect, it } from "vitest";
import {
  dnsRecordCoreSchema,
  dnsRecordInputSchema,
  dnsZoneCoreSchema,
} from "./schema.js";

describe("dns core schemas", () => {
  it("accepts a canonical A record", () => {
    const record = dnsRecordCoreSchema.parse({
      name: "www.example.com",
      type: "A",
      content: "203.0.113.7",
      ttl: 300,
      priority: null,
    });
    expect(record.ttl).toBe(300);
  });

  it("accepts wildcard and underscore owners", () => {
    dnsRecordCoreSchema.parse({
      name: "*.example.com",
      type: "CNAME",
      content: "edge.example.net",
      ttl: null,
      priority: null,
    });
    dnsRecordCoreSchema.parse({
      name: "_dmarc.example.com",
      type: "TXT",
      content: "v=DMARC1; p=none",
      ttl: 3600,
      priority: null,
    });
  });

  it("null ttl means provider-managed, and sentinel ttls stay in raw", () => {
    const record = dnsRecordCoreSchema.parse({
      name: "example.com",
      type: "A",
      content: "203.0.113.7",
      ttl: null,
      priority: null,
    });
    expect(record.ttl).toBeNull();
  });

  it("rejects junk names and empty content", () => {
    expect(() =>
      dnsRecordCoreSchema.parse({
        name: "-bad-.example.com",
        type: "A",
        content: "203.0.113.7",
        ttl: 300,
        priority: null,
      }),
    ).toThrow();
    expect(() =>
      dnsRecordInputSchema.parse({ name: "example.com", type: "TXT", content: "" }),
    ).toThrow();
  });

  it("zone status is a closed enum", () => {
    expect(() =>
      dnsZoneCoreSchema.parse({
        name: "example.com",
        status: "weird",
        nameservers: [],
      }),
    ).toThrow();
  });
});
