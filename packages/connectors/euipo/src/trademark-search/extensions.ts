/**
 * Declared extensions (spec §10): every one carries a JSON Schema and a
 * portability annotation, so the ledger can answer "what would this cost me
 * to move" as a number rather than an opinion.
 */

import type { ExtensionDeclaration } from "@trusplex/kernel";

export const trademarkSearchExtensionDeclarations: readonly ExtensionDeclaration[] =
  [
    {
      key: "ext.euipo.top_marks",
      description:
        "The first page of matched marks behind the hit count (application number, verbal element, status), so the dashboard can show what collided without a second query.",
      schema: {
        type: "array",
        items: {
          type: "object",
          properties: {
            applicationNumber: { type: "string" },
            verbalElement: { type: "string" },
            status: { type: "string" },
          },
          required: ["applicationNumber", "verbalElement", "status"],
          additionalProperties: false,
        },
      },
      // Every register can name the marks behind its count — the field
      // names are EUIPO's, the concept is not.
      portability: "common",
    },
  ];
