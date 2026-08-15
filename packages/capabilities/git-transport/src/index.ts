export {
  gitRepositoryCoreSchema,
  gitRefSchema,
  type GitRepositoryCore,
  type GitRef,
  type GitRemote,
} from "./schema.js";

export {
  GIT_TRANSPORT,
  GIT_TRANSPORT_RESOURCE,
  type GitTransportCapability,
} from "./operations.js";

export {
  GIT_TRANSPORT_FEATURES,
  GIT_TRANSPORT_LIMITS,
  GIT_TRANSPORT_VERB_FEATURES,
  type GitTransportFeature,
} from "./declaration.js";

export {
  UPLOAD_PACK_SERVICE,
  FLUSH_PKT,
  refAdvertisementUrl,
  shortRefName,
  classifyRef,
  readPktLines,
  parseRefAdvertisement,
  defaultBranchFrom,
  pktLine,
} from "./wire.js";
