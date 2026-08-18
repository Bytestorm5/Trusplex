/**
 * Runs the capability-shipped conformance suites (spec §6) against recorded
 * fixtures. The suites come from the capability packages; this file only
 * supplies the harness.
 */

import { runDnsConformance } from "@trusplex/capability-dns/testing";
import { runDomainRegistrationConformance } from "@trusplex/capability-domain-registration/testing";
import { runServiceDeploymentConformance } from "@trusplex/capability-service-deployment/testing";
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

runServiceDeploymentConformance("cloudflare (recorded fixtures)", {
  make: async () => ({
    instance: makeInstance(),
    workloadName: "api-worker",
    // api-worker's env holds a secret_text binding — the unreadable value
    // the §6.1 preservation test bites on.
    envWorkloadName: "api-worker",
    cleanReleaseLabel: "v2",
    // v1 references a deleted KV namespace: blocked in the plan, refused on apply.
    blockedReleaseLabel: "v1",
    ghostWorkloadUrn: makeUrn({
      accountId: asAccountId("acct_01acme"),
      capability: asCapability("service_deployment"),
      resourceType: "workload",
      providerResourceId: "no-such-worker",
    }),
  }),
});
