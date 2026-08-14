import { describe, expect, it } from "vitest";
import { trademarkQuerySchema, trademarkScreenCoreSchema } from "./schema.js";

describe("trademark_search schemas", () => {
  it("defaults nice classes and bounds them", () => {
    expect(trademarkQuerySchema.parse({ term: "trusplex" }).niceClasses).toEqual([]);
    expect(() =>
      trademarkQuerySchema.parse({ term: "x", niceClasses: [46] }),
    ).toThrow();
  });

  it("status is a closed set — no fabricated verdicts", () => {
    expect(() =>
      trademarkScreenCoreSchema.parse({
        term: "x",
        status: "probably_fine",
        registries: [],
        note: null,
      }),
    ).toThrow();
  });
});
