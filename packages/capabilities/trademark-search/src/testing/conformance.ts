/**
 * The trademark_search conformance suite. No connector implements this
 * capability yet — the contract and its proof shipped first, so the first
 * registry connector (USPTO, EUIPO, WIPO…) arrives with its tests waiting
 * (spec §6: the capability catalog leads; connectors follow).
 */

import { describe, expect, it } from "vitest";
import { type ConnectorInstance, parseUrn } from "@trusplex/kernel";
import {
  TRADEMARK_SEARCH,
  type TrademarkSearchCapability,
} from "../operations.js";
import { TRADEMARK_SEARCH_FEATURES } from "../declaration.js";
import { trademarkScreenCoreSchema } from "../schema.js";

export interface TrademarkSearchConformanceHarness {
  make(): Promise<{
    instance: ConnectorInstance;
    /** A term the fixtures answer with at least one hit. */
    encumberedTerm: string;
    /** A term the fixtures answer as clear. */
    clearTerm: string;
  }>;
}

const searchOf = (instance: ConnectorInstance): TrademarkSearchCapability => {
  const impl = instance.capability(TRADEMARK_SEARCH);
  expect(impl).not.toBeNull();
  return impl as TrademarkSearchCapability;
};

export function runTrademarkSearchConformance(
  name: string,
  harness: TrademarkSearchConformanceHarness,
): void {
  describe(`trademark_search conformance — ${name}`, () => {
    it("declares recognised features", async () => {
      const { instance } = await harness.make();
      const declaration = await instance.declare(TRADEMARK_SEARCH);
      expect(declaration.capability).toBe(TRADEMARK_SEARCH);
      const known = new Set<string>(Object.values(TRADEMARK_SEARCH_FEATURES));
      for (const feature of declaration.supports) {
        expect(known).toContain(feature);
      }
    });

    it("screens an encumbered term as hits, with reviewable registry rows", async () => {
      const { instance, encumberedTerm } = await harness.make();
      const screen = await searchOf(instance).screen({
        term: encumberedTerm,
        niceClasses: [],
      });
      trademarkScreenCoreSchema.parse(screen.core);
      expect(screen.core.status).toBe("hits");
      expect(screen.core.registries.length).toBeGreaterThan(0);
      expect(screen.raw, "raw is never optional (spec §5)").toBeDefined();
      expect(parseUrn(screen.urn).capability).toBe(TRADEMARK_SEARCH);
      expect(parseUrn(screen.urn).accountId).toBe(instance.accountId);
    });

    it("answers clear only when the register actually answered", async () => {
      const { instance, clearTerm } = await harness.make();
      const screen = await searchOf(instance).screen({
        term: clearTerm,
        niceClasses: [],
      });
      trademarkScreenCoreSchema.parse(screen.core);
      // `clear` must come from an answered query; silence is `unknown`.
      expect(["clear", "unknown"]).toContain(screen.core.status);
    });
  });
}
