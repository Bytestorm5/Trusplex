/**
 * Declared extensions (spec §10): every one carries a JSON Schema and a
 * portability annotation, so the ledger can answer "what would this cost me
 * to move" as a number rather than an opinion.
 */

import type { ExtensionDeclaration } from "@trusplex/kernel";

export const gitTransportExtensionDeclarations: readonly ExtensionDeclaration[] = [
  {
    key: "ext.github.fork",
    description: "The repository was forked from another repository.",
    schema: { type: "boolean" },
    // Forks exist at GitLab, Gitea, Forgejo and Bitbucket alike.
    portability: "common",
  },
  {
    key: "ext.github.topics",
    description: "Repository topics (labels applied to the repository).",
    schema: { type: "array", items: { type: "string" } },
    portability: "common",
  },
  {
    key: "ext.github.permissions",
    description:
      "What the connected credential may do with this repository, as GitHub reports it.",
    schema: {
      type: "object",
      properties: {
        admin: { type: "boolean" },
        push: { type: "boolean" },
        pull: { type: "boolean" },
      },
      required: ["admin", "push", "pull"],
      additionalProperties: false,
    },
    portability: "common",
  },
];
