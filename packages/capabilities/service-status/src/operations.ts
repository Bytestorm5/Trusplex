import {
  type Capability,
  type Resource,
  asCapability,
} from "@trusplex/kernel";
import type { MonitoredServiceCore, ServiceStatusCore } from "./schema.js";

export const SERVICE_STATUS: Capability = asCapability("service_status");

export const SERVICE_STATUS_RESOURCE = {
  service: "service",
  status: "status",
} as const;

/**
 * Answering for OTHER services is a capability; answering for the vendor
 * behind the account is the kernel's StatusReporter contract. A
 * service_status implementation monitors third parties; it does not use
 * this interface to describe its own health.
 */
export interface ServiceStatusCapability {
  /**
   * Resolve a free-form term — a status page URL, a company slug, a product
   * name — into the services this source can actually answer for. Returns
   * only candidates the source ANSWERED for during the search: a candidate
   * in this list is a promise that `currentStatus` works on it.
   */
  searchServices(term: string): Promise<Resource<MonitoredServiceCore>[]>;
  /** Current status of one service, by the id a search candidate carried. */
  currentStatus(service: string): Promise<Resource<ServiceStatusCore>>;
}
