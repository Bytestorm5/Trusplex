import { describe, expect, it } from "vitest";
import {
  AmbiguousTargetError,
  NotFoundError,
  asAccountId,
  asCapability,
  asConnectorId,
  asProjectId,
  makeUrn,
} from "@trusplex/kernel";
import {
  resolveAccount,
  type BoundAccount,
  type ResolutionContext,
} from "../src/index.js";

const dns = asCapability("dns");
const project = asProjectId("proj_1");
const acctA = asAccountId("acct_A");
const acctB = asAccountId("acct_B");

const accounts = new Map<ReturnType<typeof asAccountId>, BoundAccount>([
  [acctA, { accountId: acctA, connectorId: asConnectorId("cloudflare"), label: "Cloudflare — Acme Corp" }],
  [acctB, { accountId: acctB, connectorId: asConnectorId("cloudflare"), label: "Cloudflare — personal" }],
]);

const ctx: ResolutionContext = {
  projectId: project,
  accounts,
  bindings: [
    { projectId: project, capability: dns, accountId: acctA, isDefault: true },
    { projectId: project, capability: dns, accountId: acctB, isDefault: false },
  ],
};

describe("resolution order (spec §8.6)", () => {
  it("1: explicit accountId always wins", () => {
    expect(
      resolveAccount({ capability: dns, explicitAccountId: acctB, isCreate: true }, ctx),
    ).toBe(acctB);
  });

  it("1: explicit but unbound account is NotFound, not a silent fallback", () => {
    expect(() =>
      resolveAccount(
        { capability: dns, explicitAccountId: asAccountId("acct_ghost") },
        ctx,
      ),
    ).toThrow(NotFoundError);
  });

  it("2: a URN resolves by ownership — unambiguous by construction", () => {
    const urn = makeUrn({
      accountId: acctB,
      capability: dns,
      resourceType: "record",
      providerResourceId: "r1",
    });
    expect(resolveAccount({ capability: dns, urn }, ctx)).toBe(acctB);
  });

  it("3: the project default applies to creates only", () => {
    expect(resolveAccount({ capability: dns, isCreate: true }, ctx)).toBe(acctA);
  });

  it("4: a natural key matching two accounts is a hard error listing candidates", () => {
    // Both accounts hold a zone for the same apex — the §12 acceptance case.
    const attempt = () =>
      resolveAccount(
        { capability: dns, matchingAccountIds: [acctA, acctB] },
        ctx,
      );
    expect(attempt).toThrow(AmbiguousTargetError);
    try {
      attempt();
    } catch (error) {
      const ambiguous = error as AmbiguousTargetError;
      expect(ambiguous.candidates).toHaveLength(2);
      expect(ambiguous.candidates.map((c) => c.label)).toContain(
        "Cloudflare — personal",
      );
    }
  });

  it("4: non-creates never fall back to the default", () => {
    expect(() => resolveAccount({ capability: dns }, ctx)).toThrow(
      AmbiguousTargetError,
    );
  });

  it("a single natural-key match resolves without the default", () => {
    expect(
      resolveAccount({ capability: dns, matchingAccountIds: [acctB] }, ctx),
    ).toBe(acctB);
  });
});
