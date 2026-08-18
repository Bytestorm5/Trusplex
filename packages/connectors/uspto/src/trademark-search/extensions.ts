/**
 * Declared extensions (spec §10): every one carries a JSON Schema and a
 * portability annotation, so the ledger can answer "what would this cost me
 * to move" as a number rather than an opinion.
 */

import type { ExtensionDeclaration } from "@trusplex/kernel";

export const trademarkSearchExtensionDeclarations: readonly ExtensionDeclaration[] =
  [
    {
      key: "ext.uspto.top_marks",
      description:
        "The first page of matched marks behind the hit count (serial number, wordmark, status), so the dashboard can show what collided without a second query.",
      schema: {
        type: "array",
        items: {
          type: "object",
          properties: {
            serialNumber: { type: "string" },
            wordmark: { type: "string" },
            status: { type: "string" },
          },
          required: ["serialNumber", "wordmark", "status"],
          additionalProperties: false,
        },
      },
      // Every register can name the marks behind its count — the field
      // names are USPTO's, the concept is not.
      portability: "common",
    },
  ];
