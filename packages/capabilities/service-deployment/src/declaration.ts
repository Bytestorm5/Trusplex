/**
 * Declaration features and limits for service_deployment (capability spec
 * §4). Seven declarations, not two: `accepts` + `scale_to_zero` survives
 * only as a filter. Each declaration is a UI gray-out and a write-time
 * validation, NOT a branch in the write path.
 *
 * Encoding into the kernel's CapabilityDeclaration:
 * - verb availability and the LIST-VALUED axes (`kinds_supported`,
 *   `source_inputs`, `env_value_kinds`, hostable runtime contracts) are
 *   `supports` entries;
 * - the SCALAR axes (`deploy_granularity`, `release_model`, `scale.*`,
 *   `regions.*`, `registry_scope`) are `limits` entries, parsed back into a
 *   typed profile by `deploymentProfileOf`.
 */

import type { CapabilityDeclaration } from "@trusplex/kernel";
import {
  envVarKindSchema,
  runtimeContractSchema,
  sourceInputSchema,
  workloadKindSchema,
  type EnvVarKind,
  type RuntimeContract,
  type SourceInput,
  type WorkloadKind,
} from "./schema.js";

// ── verb features ────────────────────────────────────────────────────

export const DEPLOYMENT_FEATURES = {
  workloadList: "workload.list",
  workloadGet: "workload.get",
  releaseList: "release.list",
  releasePlan: "release.plan",
  releaseApply: "release.apply",
  envRead: "env.read",
  envWrite: "env.write",
  /**
   * Shipping NEW source/bundles through Trusplex. Absent in this slice —
   * deploys keep coming from the provider's own tooling; Trusplex reads,
   * promotes, rolls back, and edits vars.
   */
  deployCreate: "deploy.create",
  applicationList: "application.list",
} as const;

export type DeploymentFeature =
  (typeof DEPLOYMENT_FEATURES)[keyof typeof DEPLOYMENT_FEATURES];

/** `kinds_supported` (§4): which workload kinds this account offers. */
export const kindFeature = (kind: WorkloadKind): string => `kind.${kind}`;

/** `source_inputs` (§4). */
export const sourceInputFeature = (input: SourceInput): string =>
  `source_input.${input}`;

/** `env_value_kinds` (§4): which §6 value kinds the provider can express. */
export const envValueKindFeature = (kind: EnvVarKind): string =>
  `env_value_kind.${kind}`;

/** Which runtime contracts this account can host (§4 — declared per workload). */
export const runtimeContractFeature = (contract: RuntimeContract): string =>
  `runtime_contract.${contract}`;

/** Every recognised `supports` entry — the conformance suite holds names to this set. */
export const KNOWN_DEPLOYMENT_FEATURES: ReadonlySet<string> = new Set([
  ...Object.values(DEPLOYMENT_FEATURES),
  ...workloadKindSchema.options.map(kindFeature),
  ...sourceInputSchema.options.map(sourceInputFeature),
  ...envVarKindSchema.options.map(envValueKindFeature),
  ...runtimeContractSchema.options.map(runtimeContractFeature),
]);

/** Maps a verb to the feature that must be declared for it. */
export const DEPLOYMENT_VERB_FEATURES: Readonly<Record<string, DeploymentFeature>> = {
  listWorkloads: DEPLOYMENT_FEATURES.workloadList,
  getWorkload: DEPLOYMENT_FEATURES.workloadGet,
  listReleases: DEPLOYMENT_FEATURES.releaseList,
  planRelease: DEPLOYMENT_FEATURES.releasePlan,
  applyRelease: DEPLOYMENT_FEATURES.releaseApply,
  setEnvVars: DEPLOYMENT_FEATURES.envWrite,
  listApplications: DEPLOYMENT_FEATURES.applicationList,
};

// ── scalar declarations (limits keys) ────────────────────────────────

export const DEPLOYMENT_DECLARATIONS = {
  /** `workload | application` — can one workload be mutated independently? */
  deployGranularity: "deployGranularity",
  /** `pointer | weighted | in_place` — how a new release takes traffic. */
  releaseModel: "releaseModel",
  /** `none | stop | suspend` — NOT a boolean (Fly's autostop is tri-state). */
  scaleToZero: "scaleToZero",
  /**
   * Handler-contract providers are scale-to-zero by construction with no
   * operator control: `to_zero: none` with this false, rather than
   * pretending there is a knob.
   */
  scaleToZeroOperatorControlled: "scaleToZeroOperatorControlled",
  /** `requests | cpu | replicas` — same verb, different control loop. */
  scaleDimension: "scaleDimension",
  /** `global | primary_region` — Fly's floor applies to the primary region only. */
  scaleFloorScope: "scaleFloorScope",
  /** `single | per_instance | global`. */
  regionsModel: "regionsModel",
  /** Whether placement hints are honoured at the supported API level. */
  placementHints: "placementHints",
  /** `any | provider_owned` — required when `prebuilt_image` is declared. */
  registryScope: "registryScope",
} as const;

const DEPLOY_GRANULARITIES = ["workload", "application"] as const;
const RELEASE_MODELS = ["pointer", "weighted", "in_place"] as const;
const SCALE_TO_ZERO = ["none", "stop", "suspend"] as const;
const SCALE_DIMENSIONS = ["requests", "cpu", "replicas"] as const;
const FLOOR_SCOPES = ["global", "primary_region"] as const;
const REGION_MODELS = ["single", "per_instance", "global"] as const;
const REGISTRY_SCOPES = ["any", "provider_owned"] as const;

export type DeployGranularity = (typeof DEPLOY_GRANULARITIES)[number];
export type ReleaseModel = (typeof RELEASE_MODELS)[number];
export type ScaleToZero = (typeof SCALE_TO_ZERO)[number];
export type ScaleDimension = (typeof SCALE_DIMENSIONS)[number];
export type ScaleFloorScope = (typeof FLOOR_SCOPES)[number];
export type RegionsModel = (typeof REGION_MODELS)[number];
export type RegistryScope = (typeof REGISTRY_SCOPES)[number];

/**
 * The declaration parsed back into typed axes. Null means "not declared" —
 * the UI renders that as unknown, never as a guessed default.
 */
export interface DeploymentProfile {
  deployGranularity: DeployGranularity | null;
  releaseModel: ReleaseModel | null;
  scale: {
    toZero: ScaleToZero | null;
    operatorControlled: boolean | null;
    dimension: ScaleDimension | null;
    floorScope: ScaleFloorScope | null;
  };
  regions: {
    model: RegionsModel | null;
    placementHints: boolean | null;
  };
  registryScope: RegistryScope | null;
  kinds: WorkloadKind[];
  sourceInputs: SourceInput[];
  envValueKinds: EnvVarKind[];
  runtimeContracts: RuntimeContract[];
}

const scalar = <T extends string>(
  limits: CapabilityDeclaration["limits"],
  key: string,
  allowed: readonly T[],
): T | null => {
  const value = limits[key];
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
};

const flag = (
  limits: CapabilityDeclaration["limits"],
  key: string,
): boolean | null => {
  const value = limits[key];
  return typeof value === "boolean" ? value : null;
};

const listed = <T extends string>(
  supports: readonly string[],
  prefix: string,
  allowed: readonly T[],
): T[] =>
  allowed.filter((value) => supports.includes(`${prefix}.${value}`));

export function deploymentProfileOf(
  declaration: CapabilityDeclaration,
): DeploymentProfile {
  const { supports, limits } = declaration;
  const d = DEPLOYMENT_DECLARATIONS;
  return {
    deployGranularity: scalar(limits, d.deployGranularity, DEPLOY_GRANULARITIES),
    releaseModel: scalar(limits, d.releaseModel, RELEASE_MODELS),
    scale: {
      toZero: scalar(limits, d.scaleToZero, SCALE_TO_ZERO),
      operatorControlled: flag(limits, d.scaleToZeroOperatorControlled),
      dimension: scalar(limits, d.scaleDimension, SCALE_DIMENSIONS),
      floorScope: scalar(limits, d.scaleFloorScope, FLOOR_SCOPES),
    },
    regions: {
      model: scalar(limits, d.regionsModel, REGION_MODELS),
      placementHints: flag(limits, d.placementHints),
    },
    registryScope: scalar(limits, d.registryScope, REGISTRY_SCOPES),
    kinds: listed(supports, "kind", workloadKindSchema.options),
    sourceInputs: listed(supports, "source_input", sourceInputSchema.options),
    envValueKinds: listed(supports, "env_value_kind", envVarKindSchema.options),
    runtimeContracts: listed(
      supports,
      "runtime_contract",
      runtimeContractSchema.options,
    ),
  };
}
