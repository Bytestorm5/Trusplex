/**
 * Runs the capability-shipped conformance suite (spec §6) against recorded
 * fixtures. The suite comes from the capability package; this file only
 * supplies the harness — the second register to land against the contract
 * that shipped waiting for it (ADR-0009).
 */

import { runTrademarkSearchConformance } from "@trusplex/capability-trademark-search/testing";
import euipo from "../src/index.js";
import { FakeEuipo, trademark } from "./fake-euipo.js";
import { makeCtx } from "./support.js";

const CLIENT_ID = "app-acme";
const SECRET = "s3cret";
const ACCOUNT = "acct_01acme";

function makeInstance() {
  const fake = new FakeEuipo();
  fake.addApp(CLIENT_ID, {
    secret: SECRET,
    trademarks: [
      trademark("ACME"),
      trademark("ACME COFFEE", {
        status: "APPLICATION_PUBLISHED",
        niceClasses: [30],
      }),
      // Dead marks never count as hits — the live-status filter is part
      // of the recorded contract.
      trademark("ACME LEGACY", { status: "EXPIRED" }),
    ],
  });
  return euipo.create(
    makeCtx({
      accountId: ACCOUNT,
      clientId: CLIENT_ID,
      secret: SECRET,
      fetch: fake.fetch,
    }),
  );
}

runTrademarkSearchConformance("euipo (recorded fixtures)", {
  make: async () => ({
    instance: makeInstance(),
    encumberedTerm: "acme",
    clearTerm: "zyxxyqbrand",
  }),
});
