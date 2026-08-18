/**
 * USPTO's trademark_search implementation.
 *
 * The screen is answered by the register's own term index — the same
 * backend the official Trademark Search UI queries — and the three-way
 * status is taken literally (spec, capability schema): `hits` and `clear`
 * only when the register actually answered; a throttle or outage degrades
 * to `unknown` with the failure named, because a fabricated `clear` is the
 * one answer this capability must never invent. Credential problems are
 * different — a refused key is a broken Connection and propagates.
 */

import {
  RateLimitError,
  NotFoundError,
  ProviderError,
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
import type { UsptoClient } from "../core/client.js";
import {
  SEARCH_PATH,
  TOP_MARKS,
  reviewUrl,
  screenKey,
  searchRequest,
  topMarks,
  totalOf,
  type TmSearchResponse,
} from "./mapping.js";

export const USPTO_ID = asConnectorId("uspto");

const REGISTRY_NAME = "USPTO";

export class UsptoTrademarkSearch implements TrademarkSearchCapability {
  private readonly ctx: InstanceContext;
  private readonly client: UsptoClient;

  constructor(ctx: InstanceContext, client: UsptoClient) {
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
      // The enterprise gateway's documented budget: 60 requests per API
      // key per minute — surfaced so the dashboard can say why screens
      // queue rather than letting them 429.
      limits: { requestsPerMinute: 60 },
      notes: [
        "Hit counts come from the federal register's own search system; the USPTO.gov API key is verified against the TSDR gateway.",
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
    const url = reviewUrl(this.client.searchBaseUrl, term);

    let response: TmSearchResponse;
    try {
      response = await this.client.search<TmSearchResponse>(
        SEARCH_PATH,
        searchRequest(term, niceClasses),
      );
    } catch (error) {
      // Throttled or down is "the register could not answer" — the
      // capability's `unknown`, never a fabricated `clear`. Anything else
      // (a refused key, a rejected query) is a broken Connection and
      // propagates.
      if (
        error instanceof RateLimitError ||
        error instanceof ProviderError ||
        error instanceof NotFoundError
      ) {
        return this.envelope(term, niceClasses, {
          status: "unknown",
          hits: null,
          url,
          note: `USPTO did not answer the screen: ${error.message}`,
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
        note: "USPTO answered with a shape this connector cannot read",
        ext: {},
        raw: response,
      });
    }

    return this.envelope(term, niceClasses, {
      status: total > 0 ? "hits" : "clear",
      hits: total,
      url,
      note:
        total > TOP_MARKS
          ? `Only the first ${TOP_MARKS} matched marks are carried on the resource`
          : null,
      ext: total > 0 ? { "ext.uspto.top_marks": topMarks(response) } : {},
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
        connectorId: USPTO_ID,
        fetchedAt: new Date(this.ctx.clock.now()).toISOString(),
      },
    };
  }
}
