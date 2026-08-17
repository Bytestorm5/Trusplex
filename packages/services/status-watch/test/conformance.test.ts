import { describe, expect, it } from "vitest";
import { ValidationError } from "@trusplex/kernel";
import {
  SERVICE_STATUS,
  type ServiceStatusCapability,
} from "@trusplex/capability-service-status";
import { runServiceStatusConformance } from "@trusplex/capability-service-status/testing";
import statusWatchService, { REPORTS_EXT_KEY } from "../src/index.js";
import { FakeStatusSources, makeCtx } from "./fake-status-sources.js";

runServiceStatusConformance("trusplex-status (recorded fixtures)", {
  make: async () => ({
    instance: statusWatchService.create(
      makeCtx({ accountId: "acct_watch", fetch: new FakeStatusSources().fetch }),
    ),
    operationalService: "statuspage:https://status.acme.dev",
    disruptedService: "statuspage:https://status.umbrella.example",
    searchTerm: "https://status.acme.dev",
  }),
});

runServiceStatusConformance("trusplex-status (downdetector fixtures)", {
  make: async () => ({
    instance: statusWatchService.create(
      makeCtx({ accountId: "acct_watch", fetch: new FakeStatusSources().fetch }),
    ),
    operationalService: "downdetector:acme",
    disruptedService: "downdetector:umbrella",
    searchTerm: "umbrella",
  }),
});

describe("status watch specifics", () => {
  const statusOf = () => {
    const instance = statusWatchService.create(
      makeCtx({ accountId: "acct_watch", fetch: new FakeStatusSources().fetch }),
    );
    return instance.capability(SERVICE_STATUS) as ServiceStatusCapability;
  };

  it("reads the vendor's own words off both source kinds", async () => {
    const watch = statusOf();
    const page = await watch.currentStatus("statuspage:https://status.umbrella.example");
    expect(page.core.level).toBe("down");
    expect(page.core.summary).toContain("Elevated error rates on the API");
    expect(page.core.name).toBe("Umbrella Platform");

    const crowd = await watch.currentStatus("downdetector:umbrella");
    expect(crowd.core.level).toBe("down");
    expect(crowd.core.summary).toBe("User reports indicate problems at Umbrella");
    expect(crowd.core.name).toBe("Umbrella");
    expect(crowd.ext[REPORTS_EXT_KEY]).toEqual({ latest: 986 });
  });

  it("falls back to status.json for rollup-only pages", async () => {
    const status = await statusOf().currentStatus(
      "statuspage:https://status.rollup.example",
    );
    expect(status.core.level).toBe("degraded");
    expect(status.core.name).toBe("Rollup Only");
  });

  it("normalises pasted API URLs and Downdetector page URLs", async () => {
    const watch = statusOf();
    const viaApiUrl = await watch.searchServices(
      "https://status.acme.dev/api/v2/summary.json",
    );
    expect(viaApiUrl.map((c) => c.core.service)).toEqual([
      "statuspage:https://status.acme.dev",
    ]);
    const viaPageUrl = await watch.searchServices(
      "https://downdetector.com/status/acme/",
    );
    expect(viaPageUrl.map((c) => c.core.service)).toEqual(["downdetector:acme"]);
  });

  it("search returns nothing for targets that did not answer — no candidate, no promise", async () => {
    const watch = statusOf();
    expect(await watch.searchServices("https://nowhere.example")).toEqual([]);
    expect(await watch.searchServices("no-such-company")).toEqual([]);
    expect(await watch.searchServices("")).toEqual([]);
  });

  it("rejects service ids it never minted", async () => {
    await expect(statusOf().currentStatus("pingdom:whatever")).rejects.toThrow(
      ValidationError,
    );
  });
});
