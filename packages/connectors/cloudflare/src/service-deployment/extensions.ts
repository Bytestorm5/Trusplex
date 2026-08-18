/**
 * Declared `ext.cloudflare.*` extensions for service_deployment.
 *
 * `attachments` is the capability spec's §7 typed-list encoding of
 * cross-capability references — Cloudflare bindings (KV, R2, D1, Durable
 * Objects, services, queues, AI) and Containers. It is DELIBERATELY
 * ext-namespaced rather than Core: it stays here until a second provider
 * genuinely populates it (spec §7 "Staging, deliberately"). Each entry
 * carries the verbatim binding object — raw is authoritative, and on write
 * the preserved syntax is emitted untouched (§7.4).
 */

import type { ExtensionDeclaration } from "@trusplex/kernel";

export const EXT_ATTACHMENTS = "ext.cloudflare.attachments";
export const EXT_COMPATIBILITY_DATE = "ext.cloudflare.compatibility_date";

export const serviceDeploymentExtensionDeclarations: readonly ExtensionDeclaration[] =
  [
    {
      key: EXT_ATTACHMENTS,
      description:
        "Typed references from this Worker to resources owned by other capabilities: KV, R2, D1, Durable Objects, services, queues, AI — and Containers, which ship as part of the Worker deploy and are an attachment, not a peer workload. Read-only; `binding` preserves the provider object verbatim.",
      schema: {
        type: "array",
        items: {
          type: "object",
          required: ["type", "name", "target", "binding"],
          properties: {
            type: { type: "string" },
            name: { type: "string" },
            target: { type: ["string", "null"] },
            binding: { type: "object" },
          },
        },
      },
      portability: "proprietary",
    },
    {
      key: EXT_COMPATIBILITY_DATE,
      description:
        "The Workers runtime compatibility date this script is pinned to. Read-only.",
      schema: { type: ["string", "null"] },
      portability: "proprietary",
    },
  ];
