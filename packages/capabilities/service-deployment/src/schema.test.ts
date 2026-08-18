import { describe, expect, it } from "vitest";
import {
  envVarEditSchema,
  envVarValueSchema,
  releasePlanSchema,
  workloadCoreSchema,
} from "./schema.js";
import { deploymentProfileOf, KNOWN_DEPLOYMENT_FEATURES } from "./declaration.js";
import { SERVICE_DEPLOYMENT } from "./operations.js";

const httpServerWorkload = {
  name: "api",
  kind: "web",
  runtimeContract: "http_server",
  source: { type: "dockerfile", registry: null, builder: null, ref: "main" },
  resources: { cpu: 1, memoryMb: 512, instanceClass: null },
  env: [],
  health: { path: "/healthz", port: 8080, timeoutSeconds: 5 },
  domains: [{ hostname: "api.example.com", kind: "custom_domain" }],
};

describe("env var values are a discriminated union, not strings", () => {
  it("accepts the three kinds", () => {
    envVarValueSchema.parse({ kind: "literal", value: "https://api.example.com" });
    envVarValueSchema.parse({ kind: "write_only" });
    envVarValueSchema.parse({
      kind: "provider_ref",
      raw: { fromDatabase: { name: "app-db", property: "connectionString" } },
      portability: "proprietary",
    });
  });

  it("rejects bare strings and unknown kinds", () => {
    expect(() => envVarValueSchema.parse("plain-string")).toThrow();
    expect(() => envVarValueSchema.parse({ kind: "secret" })).toThrow();
  });

  it("provider_ref is always proprietary — a resolvable ref sharpens in v2, not here", () => {
    expect(() =>
      envVarValueSchema.parse({
        kind: "provider_ref",
        raw: "${db.DATABASE_URL}",
        portability: "common",
      }),
    ).toThrow();
  });
});

describe("env var writes are plaintext-only in v1 (§6.1)", () => {
  it("accepts set-literal and remove", () => {
    envVarEditSchema.parse({
      op: "set",
      key: "API_URL",
      value: { kind: "literal", value: "https://api.example.com" },
    });
    envVarEditSchema.parse({ op: "remove", key: "API_URL" });
  });

  it("structurally refuses authoring refs and write-only values", () => {
    expect(() =>
      envVarEditSchema.parse({ op: "set", key: "SECRET", value: { kind: "write_only" } }),
    ).toThrow();
    expect(() =>
      envVarEditSchema.parse({
        op: "set",
        key: "DB",
        value: { kind: "provider_ref", raw: "${db.DATABASE_URL}", portability: "proprietary" },
      }),
    ).toThrow();
    expect(() => envVarEditSchema.parse({ op: "set", key: "A B", value: { kind: "literal", value: "x" } })).toThrow();
  });
});

describe("runtime_contract gates field applicability (§4)", () => {
  it("accepts an http_server workload with probe config", () => {
    workloadCoreSchema.parse(httpServerWorkload);
  });

  it("refuses a handler workload pretending to have a port", () => {
    expect(() =>
      workloadCoreSchema.parse({
        ...httpServerWorkload,
        runtimeContract: "handler",
      }),
    ).toThrow(/handler-contract/);
    workloadCoreSchema.parse({
      ...httpServerWorkload,
      runtimeContract: "handler",
      health: { path: null, port: null, timeoutSeconds: null },
    });
  });
});

describe("release plans carry irreversibility first-class (§5.4)", () => {
  it("an irreversible plan must say why", () => {
    expect(() =>
      releasePlanSchema.parse({
        kind: "rollback",
        targetLabel: "v2",
        summary: [],
        irreversible: true,
        irreversibleReasons: [],
        blockers: [],
        sideEffects: [],
      }),
    ).toThrow(/must say why/);
    releasePlanSchema.parse({
      kind: "promote",
      targetLabel: "v4",
      summary: ["traffic: v3 100% → v4 100%"],
      irreversible: true,
      irreversibleReasons: [
        "v4 changes Durable Object class lifecycle; once deployed, rollback past it is permanently blocked",
      ],
      blockers: [],
      sideEffects: [],
    });
  });
});

describe("declarations", () => {
  it("capability id is snake_case service_deployment", () => {
    expect(SERVICE_DEPLOYMENT).toBe("service_deployment");
  });

  it("parses a declaration back into a typed profile, null for the undeclared", () => {
    const profile = deploymentProfileOf({
      capability: SERVICE_DEPLOYMENT,
      supports: [
        "workload.list",
        "kind.web",
        "kind.scheduled",
        "source_input.worker_bundle",
        "env_value_kind.literal",
        "env_value_kind.write_only",
        "runtime_contract.handler",
      ],
      limits: {
        deployGranularity: "workload",
        releaseModel: "weighted",
        scaleToZero: "none",
        scaleToZeroOperatorControlled: false,
        regionsModel: "global",
      },
    });
    expect(profile.releaseModel).toBe("weighted");
    expect(profile.deployGranularity).toBe("workload");
    expect(profile.scale.toZero).toBe("none");
    expect(profile.scale.operatorControlled).toBe(false);
    expect(profile.scale.dimension).toBeNull();
    expect(profile.regions.model).toBe("global");
    expect(profile.regions.placementHints).toBeNull();
    expect(profile.kinds).toEqual(["web", "scheduled"]);
    expect(profile.sourceInputs).toEqual(["worker_bundle"]);
    expect(profile.envValueKinds).toEqual(["literal", "write_only"]);
    expect(profile.runtimeContracts).toEqual(["handler"]);
  });

  it("rejects junk limit values to null rather than passing them through", () => {
    const profile = deploymentProfileOf({
      capability: SERVICE_DEPLOYMENT,
      supports: [],
      limits: { releaseModel: "yolo", placementHints: "yes" },
    });
    expect(profile.releaseModel).toBeNull();
    expect(profile.regions.placementHints).toBeNull();
  });

  it("the known-features set covers axis features", () => {
    expect(KNOWN_DEPLOYMENT_FEATURES.has("kind.web")).toBe(true);
    expect(KNOWN_DEPLOYMENT_FEATURES.has("source_input.buildpack")).toBe(true);
    expect(KNOWN_DEPLOYMENT_FEATURES.has("env_value_kind.provider_ref")).toBe(true);
    expect(KNOWN_DEPLOYMENT_FEATURES.has("runtime_contract.http_server")).toBe(true);
    expect(KNOWN_DEPLOYMENT_FEATURES.has("kind.banana")).toBe(false);
  });
});
