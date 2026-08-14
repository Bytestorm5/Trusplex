/**
 * Account binding and resolution (spec §8.6). Pure functions — the engine
 * supplies persisted bindings and account rows and enforces the outcome.
 *
 * Resolution order for an operation:
 *   1. Explicit accountId on the request. Always wins.
 *   2. Ownership — a resource URN names its account.
 *   3. Project default for that capability, for CREATES ONLY.
 *   4. Ambiguity → hard error listing every candidate. The engine must
 *      never pick one and must never prefer the default.
 */

import {
  type AccountId,
  AmbiguousTargetError,
  type Capability,
  type ConnectorId,
  NotFoundError,
  type ProjectId,
  type ResourceUrn,
  parseUrn,
} from "@trusplex/kernel";

export interface CapabilityBinding {
  readonly projectId: ProjectId;
  readonly capability: Capability;
  readonly accountId: AccountId;
  readonly isDefault: boolean;
}

/** What resolution needs to know about a bound account. */
export interface BoundAccount {
  readonly accountId: AccountId;
  readonly connectorId: ConnectorId;
  readonly label: string;
}

export interface ResolutionRequest {
  readonly capability: Capability;
  /** Step 1: explicit account. */
  readonly explicitAccountId?: AccountId;
  /** Step 2: the resource being operated on, when one exists. */
  readonly urn?: ResourceUrn;
  /**
   * Step 3 eligibility: only creates may fall back to the project default.
   * An update/delete addressed by natural key must resolve or error.
   */
  readonly isCreate?: boolean;
  /**
   * The natural-key candidates: accounts in which the addressed name
   * resolves (e.g. every bound account holding a zone for example.com).
   * When provided, resolution happens among these; when absent, among all
   * bound accounts for the capability.
   */
  readonly matchingAccountIds?: readonly AccountId[];
}

export interface ResolutionContext {
  readonly bindings: readonly CapabilityBinding[];
  readonly accounts: ReadonlyMap<AccountId, BoundAccount>;
  readonly projectId: ProjectId;
}

export function resolveAccount(
  request: ResolutionRequest,
  ctx: ResolutionContext,
): AccountId {
  const bound = ctx.bindings.filter(
    (binding) =>
      binding.projectId === ctx.projectId &&
      binding.capability === request.capability,
  );
  const boundIds = new Set(bound.map((binding) => binding.accountId));

  // 1. Explicit always wins (it must still be bound to the project).
  if (request.explicitAccountId) {
    if (!boundIds.has(request.explicitAccountId)) {
      throw new NotFoundError(
        `Account ${request.explicitAccountId} is not bound to project ${ctx.projectId} for ${request.capability}`,
      );
    }
    return request.explicitAccountId;
  }

  // 2. Ownership: the URN names its account — unambiguous by construction.
  if (request.urn) {
    const { accountId } = parseUrn(request.urn);
    if (!boundIds.has(accountId)) {
      throw new NotFoundError(
        `Account ${accountId} (from URN) is not bound to project ${ctx.projectId} for ${request.capability}`,
      );
    }
    return accountId;
  }

  const candidates = (
    request.matchingAccountIds ?? [...boundIds]
  ).filter((id) => boundIds.has(id));

  if (candidates.length === 1) {
    return candidates[0]!;
  }

  if (candidates.length === 0) {
    throw new NotFoundError(
      `No bound account for ${request.capability} matches this operation in project ${ctx.projectId}`,
    );
  }

  // 3. Project default — creates only.
  if (request.isCreate) {
    const defaults = bound.filter(
      (binding) => binding.isDefault && candidates.includes(binding.accountId),
    );
    if (defaults.length === 1) {
      return defaults[0]!.accountId;
    }
  }

  // 4. Ambiguity is a hard error listing every candidate — never a guess,
  //    never the default (spec §8.6 step 4).
  throw new AmbiguousTargetError(
    `${request.capability} operation resolves in ${candidates.length} bound accounts — name one explicitly`,
    candidates.map((accountId) => {
      const account = ctx.accounts.get(accountId);
      return {
        accountId,
        connectorId: account?.connectorId ?? "unknown",
        label: account?.label ?? accountId,
      };
    }),
  );
}
