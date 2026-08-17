import { describe, expect, it } from "vitest";
import {
  STATUS_LEVELS,
  isStatusReporter,
  worstStatusLevel,
} from "../src/index.js";

describe("status contract", () => {
  it("merges by severity: down > degraded > unknown > operational", () => {
    expect(worstStatusLevel("operational", "unknown")).toBe("unknown");
    expect(worstStatusLevel("unknown", "degraded")).toBe("degraded");
    expect(worstStatusLevel("degraded", "down")).toBe("down");
    expect(worstStatusLevel("down", "operational")).toBe("down");
    expect(worstStatusLevel("operational", "operational")).toBe("operational");
  });

  it("the level set is closed and exported for schema reuse", () => {
    expect(STATUS_LEVELS).toEqual(["operational", "degraded", "down", "unknown"]);
  });

  it("detects capability implementations that opt into reporting", () => {
    expect(isStatusReporter({ status: async () => ({}) })).toBe(true);
    expect(isStatusReporter({})).toBe(false);
    expect(isStatusReporter(null)).toBe(false);
    expect(isStatusReporter("status")).toBe(false);
  });
});
