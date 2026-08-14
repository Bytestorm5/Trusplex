/**
 * Declared `ext.cloudflare.*` extensions for dns, each with a JSON Schema
 * and a portability annotation (spec §10 — manifest validation enforces
 * both). `proxied` is the famous one: a CDN toggle fused into a DNS record.
 * It is modelled as an extension today and becomes an `edge_proxy` linked
 * write in the next slice (spec §7.2) — the manifest already reserves the
 * vocabulary.
 */

import type { ExtensionDeclaration } from "@trusplex/kernel";

export const EXT_PROXIED = "ext.cloudflare.proxied";
export const EXT_PROXIABLE = "ext.cloudflare.proxiable";
export const EXT_COMMENT = "ext.cloudflare.comment";
export const EXT_TAGS = "ext.cloudflare.tags";

export const dnsExtensionDeclarations: readonly ExtensionDeclaration[] = [
  {
    key: EXT_PROXIED,
    description:
      "Route this record through Cloudflare's edge (orange cloud). Writable. Future edge_proxy linked write.",
    schema: { type: "boolean" },
    portability: "proprietary",
  },
  {
    key: EXT_PROXIABLE,
    description:
      "Whether Cloudflare can proxy this record type/target. Read-only.",
    schema: { type: "boolean" },
    portability: "proprietary",
  },
  {
    key: EXT_COMMENT,
    description: "Free-form record comment. Several providers offer an analog.",
    schema: { type: ["string", "null"], maxLength: 100 },
    portability: "common",
  },
  {
    key: EXT_TAGS,
    description: "Cloudflare record tags (`key:value` strings).",
    schema: { type: "array", items: { type: "string" } },
    portability: "proprietary",
  },
];

/** Extension keys accepted on write. `proxiable` is read-only. */
export const WRITABLE_EXT_KEYS: ReadonlySet<string> = new Set([
  EXT_PROXIED,
  EXT_COMMENT,
  EXT_TAGS,
]);
