export {
  type AccountId,
  type ConnectorId,
  type ProjectId,
  type Capability,
  asAccountId,
  asConnectorId,
  asProjectId,
  asCapability,
} from "./ids.js";

export {
  TrusplexError,
  type TrusplexErrorCode,
  type TrusplexErrorOptions,
  AuthError,
  NotFoundError,
  ConflictError,
  RateLimitError,
  UnsupportedError,
  ProviderError,
  ValidationError,
  AmbiguousTargetError,
  type AmbiguousCandidate,
  isTrusplexError,
} from "./errors.js";

export { type ResourceUrn, type ParsedUrn, makeUrn, parseUrn, isUrn } from "./urn.js";

export {
  type Resource,
  type ResourceMeta,
  type PortabilityAnnotation,
} from "./envelope.js";

export {
  type Credentials,
  type ApiTokenCredentials,
  type KeyPairCredentials,
  type EmailKeyCredentials,
  type NoCredentials,
  type CredentialRef,
} from "./credentials.js";

export {
  type CapabilityDeclaration,
  declarationSupports,
} from "./declaration.js";

export {
  type StatusLevel,
  type StatusReport,
  type StatusHistoryEntry,
  type StatusReporter,
  STATUS_LEVELS,
  worstStatusLevel,
  isStatusReporter,
} from "./status.js";

export {
  type Clock,
  type Logger,
  type RateLimiter,
  type FetchLike,
  type InstanceContext,
  type ExtensionDeclaration,
  type LinkedWriteDeclaration,
  type CatalogEntry,
  type ConnectorConfigField,
  type CredentialLabels,
  type CredentialSetupLink,
  type CredentialSetupGuide,
  type ConnectorManifest,
  type ConnectorInstance,
  type Connector,
} from "./connector.js";
