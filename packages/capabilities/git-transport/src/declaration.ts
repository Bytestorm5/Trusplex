/**
 * Declaration features for git_transport (spec §6, §8.3). A declaration
 * names what THIS Provider Account supports: a read-only token and an
 * owner token at the same host legitimately declare differently, and a
 * bare remote configured by URL cannot enumerate repositories at all.
 */

export const GIT_TRANSPORT_FEATURES = {
  /** Can enumerate repositories without being told their names. */
  repositoryList: "repository.list",
  repositoryRead: "repository.read",
  /** Ref advertisement over the wire protocol. */
  refList: "ref.list",
  /** The credential grants fetch over HTTPS. */
  fetchHttps: "fetch.https",
  /** The credential grants push (declared, never exercised by Trusplex yet). */
  push: "push",
} as const;

export type GitTransportFeature =
  (typeof GIT_TRANSPORT_FEATURES)[keyof typeof GIT_TRANSPORT_FEATURES];

/** Well-known limit keys so dashboards render them without guessing. */
export const GIT_TRANSPORT_LIMITS = {
  maxRepositories: "maxRepositories",
} as const;

/** Maps a verb to the feature that must be declared for it. */
export const GIT_TRANSPORT_VERB_FEATURES: Readonly<
  Record<string, GitTransportFeature>
> = {
  listRepositories: GIT_TRANSPORT_FEATURES.repositoryList,
  findRepository: GIT_TRANSPORT_FEATURES.repositoryRead,
  getRepository: GIT_TRANSPORT_FEATURES.repositoryRead,
  listRefs: GIT_TRANSPORT_FEATURES.refList,
  remoteFor: GIT_TRANSPORT_FEATURES.fetchHttps,
};
