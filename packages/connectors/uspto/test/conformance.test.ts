/**
 * Runs the capability-shipped conformance suite (spec §6) against recorded
 * fixtures. The suite comes from the capability package; this file only
 * supplies the harness — and this connector is the capability's first
 * implementation, landing against the suite that shipped waiting for it
 * (ADR-0009).
 */

import { runTrademarkSearchConformance } from "@trusplex/capability-trademark-search/testing";
import uspto from "../src/index.js";
import { FakeUspto, mark } from "./fake-uspto.js";
import { makeCtx } from "./support.js";

const KEY = "uspto-key-acme";
const ACCOUNT = "acct_01acme";

function makeInstance() {
  const fake = new FakeUspto();
  fake.addKey(KEY, {
    marks: [
      mark("ACME"),
      mark("ACME COFFEE", { status: "PENDING", internationalClasses: ["030"] }),
      // Dead marks never count as hits — alive filtering is part of the
      // recorded contract.
      mark("ACME LEGACY", { status: "CANCELLED", alive: false }),
    ],
  });
  return uspto.create(
    makeCtx({ accountId: ACCOUNT, token: KEY, fetch: fake.fetch }),
  );
}

runTrademarkSearchConformance("uspto (recorded fixtures)", {
  make: async () => ({
    instance: makeInstance(),
    encumberedTerm: "acme",
    clearTerm: "zyxxyqbrand",
  }),
});
