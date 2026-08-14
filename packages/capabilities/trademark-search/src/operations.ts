import {
  type Capability,
  type Resource,
  asCapability,
} from "@trusplex/kernel";
import type { TrademarkQuery, TrademarkScreenCore } from "./schema.js";

export const TRADEMARK_SEARCH: Capability = asCapability("trademark_search");

export const TRADEMARK_SEARCH_RESOURCE = {
  screen: "screen",
} as const;

export interface TrademarkSearchCapability {
  /** Screen a term against the register(s) this Connection reaches. */
  screen(query: TrademarkQuery): Promise<Resource<TrademarkScreenCore>>;
}
