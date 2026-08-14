export const TRADEMARK_SEARCH_FEATURES = {
  screen: "screen",
  niceClassFilter: "nice_class_filter",
} as const;

export type TrademarkSearchFeature =
  (typeof TRADEMARK_SEARCH_FEATURES)[keyof typeof TRADEMARK_SEARCH_FEATURES];
