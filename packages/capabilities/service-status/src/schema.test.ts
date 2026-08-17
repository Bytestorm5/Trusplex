import { describe, expect, it } from "vitest";
import { serviceStatusCoreSchema, statusLevelSchema } from "./schema.js";

describe("service_status schemas", () => {
  it("levels are the kernel's closed set — no fabricated verdicts", () => {
    expect(statusLevelSchema.parse("unknown")).toBe("unknown");
    expect(() => statusLevelSchema.parse("probably_fine")).toThrow();
  });

  it("a status core requires the source to have been asked at a time", () => {
    expect(() =>
      serviceStatusCoreSchema.parse({
        service: "statuspage:https://status.example.com",
        name: "Example",
        level: "operational",
        summary: null,
        checkedAt: "",
        url: null,
      }),
    ).toThrow();
  });
});
