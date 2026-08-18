/**
 * EUIPO's trademark_search implementation.
 *
 * The screen is answered by the register's Trademark Search API, and the
 * three-way status is taken literally (spec, capability schema): `hits`
 * and `clear` only when the register actually answered; a throttle or
 * outage degrades to `unknown` with the failure named, because a
 * fabricated `clear` is the one answer this capability must never invent.
 * Credential problems are different — rejected client credentials or an
 * unapproved subscription is a broken Connection and propagates.
 */

import {
  NotFoundError,
  ProviderError,
  RateLimitError,
  ValidationError,
  type CapabilityDeclaration,
  type InstanceContext,
  type Resource,
  asConnectorId,
  makeUrn,
} from "@trusplex/kernel";
import {
  TRADEMARK_SEARCH,
  TRADEMARK_SEARCH_FEATURES,
  TRADEMARK_SEARCH_RESOURCE,
  trademarkQuerySchema,
  type TrademarkQuery,
  type TrademarkScreenCore,
  type TrademarkSearchCapability,
} from "@trusplex/capability-trademark-search";
import type { EuipoClient } from "../core/client.js";
import {
  PAGE_SIZE,
  SEARCH_PATH,
  reviewUrl,
  rsqlQuery,
  screenKey,
  topMarks,
  totalOf,
  type TrademarkSearchResponse,
} from "./mapping.js";

export const EUIPO_ID = asConnectorId("euipo");

const REGISTRY_NAME = "EUIPO";

export class EuipoTrademarkSearch implements TrademarkSearchCapability {
  private readonly ctx: InstanceContext;
  private readonly client: EuipoClient;

  constructor(ctx: InstanceContext, client: EuipoClient) {
    this.ctx = ctx;
    this.client = client;
  }

  declaration(): CapabilityDeclaration {
    return {
      capability: TRADEMARK_SEARCH,
      supports: [
        TRADEMARK_SEARCH_FEATURES.screen,
        TRADEMARK_SEARCH_FEATURES.niceClassFilter,
      ],
      limits: {},
      notes: [
        "Screens cover EU trade marks and international registrations designating the EU; a production subscription answers only after EUIPO approves the application.",
      ],
    };
  }

  async screen(query: TrademarkQuery): Promise<Resource<TrademarkScreenCore>> {
    const parsed = trademarkQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new ValidationError(
        `Not a screenable trademark query: ${parsed.error.message}`,
      );
    }
    const { term, niceClasses } = parsed.data;
    const url = reviewUrl(term);

    let response: TrademarkSearchResponse;
    try {
      response = await this.client.get<TrademarkSearchResponse>(SEARCH_PATH, {
        query: rsqlQuery(term, niceClasses),
        size: PAGE_SIZE,
      });
    } catch (error) {
      // Throttled or down is "the register could not answer" — the
      // capability's `unknown`, never a fabricated `clear`. Anything else
      // (rejected credentials, a rejected query) is a broken Connection
      // and propagates.
      if (
        error instanceof RateLimitError ||
        error instanceof ProviderError ||
        error instanceof NotFoundError
      ) {
        return this.envelope(term, niceClasses, {
          status: "unknown",
          hits: null,
          url,
          note: `EUIPO did not answer the screen: ${error.message}`,
          ext: {},
          raw: { error: error.message, code: error.code },
        });
      }
      throw error;
    }

    const total = totalOf(response);
    if (total === null) {
      // An unreadable answer is not an answered query (capability schema:
      // never fabricate `clear` from silence).
      return this.envelope(term, niceClasses, {
        status: "unknown",
        hits: null,
        url,
        note: "EUIPO answered with a shape this connector cannot read",
        ext: {},
        raw: response,
      });
    }

    return this.envelope(term, niceClasses, {
      status: total > 0 ? "hits" : "clear",
      hits: total,
      url,
      note:
        total > PAGE_SIZE
          ? `Only the first ${PAGE_SIZE} matched marks are carried on the resource`
          : null,
      ext: total > 0 ? { "ext.euipo.top_marks": topMarks(response) } : {},
      raw: response,
    });
  }

  private envelope(
    term: string,
    niceClasses: readonly number[],
    answer: {
      status: TrademarkScreenCore["status"];
      hits: number | null;
      url: string;
      note: string | null;
      ext: Record<string, unknown>;
      raw: unknown;
    },
  ): Resource<TrademarkScreenCore> {
    return {
      urn: makeUrn({
        accountId: this.ctx.accountId,
        capability: TRADEMARK_SEARCH,
        resourceType: TRADEMARK_SEARCH_RESOURCE.screen,
        providerResourceId: screenKey(term, niceClasses),
      }),
      core: {
        term,
        status: answer.status,
        registries: [
          { registry: REGISTRY_NAME, hits: answer.hits, url: answer.url },
        ],
        note: answer.note,
      },
      ext: answer.ext,
      raw: answer.raw,
      meta: {
        accountId: this.ctx.accountId,
        connectorId: EUIPO_ID,
        fetchedAt: new Date(this.ctx.clock.now()).toISOString(),
      },
    };
  }
}
