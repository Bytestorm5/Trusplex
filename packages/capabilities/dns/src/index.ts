export {
  dnsRecordTypeSchema,
  dnsRecordCoreSchema,
  dnsZoneCoreSchema,
  dnsRecordInputSchema,
  dnsRecordPatchSchema,
  type DnsRecordType,
  type DnsRecordCore,
  type DnsZoneCore,
  type DnsRecordInput,
  type DnsRecordPatch,
} from "./schema.js";

export { DNS, DNS_RESOURCE, type DnsCapability } from "./operations.js";

export {
  DNS_FEATURES,
  DNS_LIMITS,
  DNS_VERB_FEATURES,
  type DnsFeature,
} from "./declaration.js";

export { DnsRecordConflictError } from "./errors.js";
