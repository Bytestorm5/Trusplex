/**
 * Declaration features for the dns capability (spec §6, §8.3). A
 * declaration names what THIS Provider Account supports; the UI grays out
 * what will fail per account, and two accounts of one connector may
 * legitimately gray out differently.
 */

export const DNS_FEATURES = {
  zoneList: "zone.list",
  recordList: "record.list",
  recordCreate: "record.create",
  recordUpdate: "record.update",
  recordDelete: "record.delete",
  wildcard: "wildcard",
  caa: "caa",
  alias: "alias",
} as const;

export type DnsFeature = (typeof DNS_FEATURES)[keyof typeof DNS_FEATURES];

/** Well-known limit keys so dashboards can render them without guessing. */
export const DNS_LIMITS = {
  maxRecordsPerZone: "maxRecordsPerZone",
  minTtlSeconds: "minTtlSeconds",
} as const;

/** Maps a dns verb to the feature that must be declared for it. */
export const DNS_VERB_FEATURES: Readonly<Record<string, DnsFeature>> = {
  listZones: DNS_FEATURES.zoneList,
  findZone: DNS_FEATURES.zoneList,
  listRecords: DNS_FEATURES.recordList,
  getRecord: DNS_FEATURES.recordList,
  createRecord: DNS_FEATURES.recordCreate,
  updateRecord: DNS_FEATURES.recordUpdate,
  deleteRecord: DNS_FEATURES.recordDelete,
};
