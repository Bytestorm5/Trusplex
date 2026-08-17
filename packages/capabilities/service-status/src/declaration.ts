export const SERVICE_STATUS_FEATURES = {
  /** `currentStatus` answers for known services. */
  status: "status",
  /** `searchServices` can resolve free-form terms into candidates. */
  search: "search",
} as const;

export type ServiceStatusFeature =
  (typeof SERVICE_STATUS_FEATURES)[keyof typeof SERVICE_STATUS_FEATURES];
