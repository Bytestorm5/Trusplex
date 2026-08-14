/**
 * Runs the capability-shipped conformance suites (spec §6) against recorded
 * fixtures. The suites come from the capability packages; this file only
 * supplies the harness.
 */

import { runDnsConformance } from "@trusplex/capability-dns/testing";
import { runDomainRegistrationConformance } from "@trusplex/capability-domain-registration/testing";
import { asAccountId, asCapability, makeUrn } from "@trusplex/kernel";
import cloudflare from "../src/index.js";
import { FakeCloudflare, loadDataset } from "./fake-cloudflare.js";
import { makeCtx } from "./support.js";

const TOKEN = "acme-token";
const ACME_ZONE_ID = "9de4eb694c380d79845d35cd939cc7a7";

function makeInstance() {
  const fake = new FakeCloudflare();
  fake.addToken(TOKEN, loadDataset("acme"));
  return cloudflare.create(
    makeCtx({ accountId: "acct_01acme", token: TOKEN, fetch: fake.fetch }),
  );
}

runDnsConformance("cloudflare (recorded fixtures)", {
  make: async () => ({
    instance: makeInstance(),
    zoneName: "example.com",
    writableName: "conformance.example.com",
    // Cloudflare provider ids are composite: zoneId/recordId.
    ghostRecordUrn: makeUrn({
      accountId: asAccountId("acct_01acme"),
      capability: asCapability("dns"),
      resourceType: "record",
      providerResourceId: `${ACME_ZONE_ID}/00000000000000000000000000000000`,
    }),
  }),
});

runDomainRegistrationConformance("cloudflare (recorded fixtures)", {
  make: async () => ({
    instance: makeInstance(),
    heldDomain: "example.com",
  }),
});
