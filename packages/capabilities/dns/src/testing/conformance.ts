/**
 * The dns conformance suite (spec §6). A connector either satisfies the
 * contract or it does not, and CI says which. Provider API drift surfaces
 * as a failing named test rather than a silent behavioural change.
 *
 * The harness supplies instances backed by recorded fixtures (PR CI) or by
 * live credentials (nightly). The suite itself never talks to a network.
 */

import { describe, expect, it } from "vitest";
import {
  type ConnectorInstance,
  NotFoundError,
  type ResourceUrn,
  UnsupportedError,
  ValidationError,
  asAccountId,
  makeUrn,
  parseUrn,
} from "@trusplex/kernel";
import { DNS, type DnsCapability } from "../operations.js";
import { DNS_FEATURES, DNS_VERB_FEATURES } from "../declaration.js";
import { dnsRecordCoreSchema, dnsZoneCoreSchema } from "../schema.js";

export interface DnsConformanceContext {
  readonly instance: ConnectorInstance;
  /** A zone name the fixture account is guaranteed to hold. */
  readonly zoneName: string;
  /** An owner name inside that zone that is safe to create/mutate/delete. */
  readonly writableName: string;
  /**
   * A well-formed record URN — in this connector's own provider-id format —
   * that points at a record that does not exist. The suite cannot mint this
   * itself: provider id formats are connector-specific (Cloudflare's are
   * composite `zoneId/recordId`), and a URN the connector never minted is
   * legitimately a ValidationError rather than a NotFoundError.
   */
  readonly ghostRecordUrn: ResourceUrn;
}

export interface DnsConformanceHarness {
  /** Fresh instance per call; instances must not share state. */
  make(): Promise<DnsConformanceContext>;
}

const dnsOf = (instance: ConnectorInstance): DnsCapability => {
  const impl = instance.capability(DNS);
  expect(impl, "connector claims dns but capability(dns) returned null").not.toBeNull();
  return impl as DnsCapability;
};

export function runDnsConformance(
  name: string,
  harness: DnsConformanceHarness,
): void {
  describe(`dns conformance — ${name}`, () => {
    it("declares the dns capability with recognised features", async () => {
      const { instance } = await harness.make();
      const declaration = await instance.declare(DNS);
      expect(declaration.capability).toBe(DNS);
      expect(declaration.supports.length).toBeGreaterThan(0);
      const known = new Set<string>(Object.values(DNS_FEATURES));
      for (const feature of declaration.supports) {
        expect(known, `undeclared feature name: ${feature}`).toContain(feature);
      }
    });

    it("lists zones as well-formed envelopes (Core + raw + meta)", async () => {
      const { instance, zoneName } = await harness.make();
      const dns = dnsOf(instance);
      const zones = await dns.listZones();
      expect(zones.length).toBeGreaterThan(0);
      for (const zone of zones) {
        dnsZoneCoreSchema.parse(zone.core);
        expect(zone.raw, "raw is never optional (spec §5)").toBeDefined();
        expect(zone.meta.accountId).toBe(instance.accountId);
        expect(zone.meta.connectorId).toBe(instance.connectorId);
        const parsed = parseUrn(zone.urn);
        expect(parsed.accountId).toBe(instance.accountId);
        expect(parsed.capability).toBe(DNS);
      }
      expect(zones.some((z) => z.core.name === zoneName)).toBe(true);
    });

    it("finds a zone by name and returns null for a zone it does not hold", async () => {
      const { instance, zoneName } = await harness.make();
      const dns = dnsOf(instance);
      const zone = await dns.findZone(zoneName);
      expect(zone).not.toBeNull();
      expect(zone?.core.name).toBe(zoneName);
      const missing = await dns.findZone("definitely-not-held-by-fixtures.invalid");
      expect(missing).toBeNull();
    });

    it("round-trips create → get → update → delete on a record", async () => {
      const { instance, zoneName, writableName } = await harness.make();
      const dns = dnsOf(instance);
      const zone = await dns.findZone(zoneName);
      expect(zone).not.toBeNull();
      if (!zone) return;

      const created = await dns.createRecord(zone.urn, {
        name: writableName,
        type: "TXT",
        content: "trusplex-conformance",
        ttl: 300,
      });
      dnsRecordCoreSchema.parse(created.core);
      expect(created.core.name).toBe(writableName);
      expect(created.core.type).toBe("TXT");
      expect(created.core.content).toContain("trusplex-conformance");
      expect(created.raw).toBeDefined();

      const fetched = await dns.getRecord(created.urn);
      expect(fetched.core.content).toBe(created.core.content);

      const updated = await dns.updateRecord(created.urn, {
        content: "trusplex-conformance-updated",
      });
      expect(updated.core.content).toContain("updated");
      expect(updated.urn).toBe(created.urn);

      await dns.deleteRecord(created.urn);
      await expect(dns.getRecord(created.urn)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });

    it("maps a missing record to NotFoundError — never a vendor error string", async () => {
      const { instance, ghostRecordUrn } = await harness.make();
      const dns = dnsOf(instance);
      await expect(dns.getRecord(ghostRecordUrn)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });

    it("rejects URNs minted for a different account (spec §7.3)", async () => {
      const { instance } = await harness.make();
      const dns = dnsOf(instance);
      const foreign = makeUrn({
        accountId: asAccountId("acct_someone_else"),
        capability: DNS,
        resourceType: "zone",
        providerResourceId: "z1",
      });
      await expect(dns.listRecords(foreign)).rejects.toBeInstanceOf(
        ValidationError,
      );
    });

    it("keeps declaration and behaviour consistent: undeclared verbs throw UnsupportedError", async () => {
      const { instance, zoneName } = await harness.make();
      const dns = dnsOf(instance);
      const declaration = await instance.declare(DNS);
      const supported = new Set(declaration.supports);
      const zone = await dns.findZone(zoneName);
      if (!zone) throw new Error("fixture zone missing");

      if (!supported.has(DNS_VERB_FEATURES["createRecord"]!)) {
        await expect(
          dns.createRecord(zone.urn, {
            name: `x.${zoneName}`,
            type: "TXT",
            content: "nope",
          }),
        ).rejects.toBeInstanceOf(UnsupportedError);
      }
      if (!supported.has(DNS_VERB_FEATURES["deleteRecord"]!)) {
        const records = await dns.listRecords(zone.urn);
        const target = records[0];
        if (target) {
          await expect(dns.deleteRecord(target.urn)).rejects.toBeInstanceOf(
            UnsupportedError,
          );
        }
      }
    });
  });
}
