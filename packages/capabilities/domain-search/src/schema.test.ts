import { describe, expect, it } from "vitest";
import { searchQuerySchema, availabilitySignalSchema } from "./schema.js";

describe("domain_search schemas", () => {
  it("defaults query knobs", () => {
    const q = searchQuerySchema.parse({ base: "trusplex" });
    expect(q.tlds).toEqual([]);
    expect(q.variants).toBe(true);
    expect(q.limit).toBe(24);
  });

  it("rejects bases that are not DNS labels", () => {
    expect(() => searchQuerySchema.parse({ base: "has space" })).toThrow();
    expect(() => searchQuerySchema.parse({ base: "Upper" })).toThrow();
    expect(() => searchQuerySchema.parse({ base: "-lead" })).toThrow();
  });

  it("availability verdicts are a closed set", () => {
    expect(() =>
      availabilitySignalSchema.parse({
        domain: "example.com",
        verdict: "maybe",
        confidence: "heuristic",
        detail: null,
        expiresAt: null,
      }),
    ).toThrow();
  });
});
