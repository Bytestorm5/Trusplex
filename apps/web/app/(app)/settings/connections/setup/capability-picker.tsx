"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Badge, Button, CapabilityChip } from "@trusplex/ui";
import { linkKeyOf, type SetupLink } from "./link-key";

/**
 * Capability selection and the credential guidance that depends on it.
 *
 * The selection drives the vendor deep link, so the two live together —
 * and because every possible link is computed on the server up front, the
 * link updates as boxes are ticked without a round trip that would throw
 * away whatever the operator had already typed in the fields beside it.
 */
export interface CapabilityPickerProps {
  capabilities: readonly string[];
  initial: readonly string[];
  /** Setup link per selection, keyed by the sorted capability list. */
  links: Record<string, SetupLink | null>;
  connectorName: string;
  instructions?: readonly string[];
  /** Shown under the link when an existing connection is being re-scoped. */
  rotationNote?: string;
}

export function CapabilityPicker({
  capabilities,
  initial,
  links,
  connectorName,
  instructions,
  rotationNote,
}: CapabilityPickerProps) {
  const [selected, setSelected] = useState<string[]>([...initial]);
  const link = links[linkKeyOf(selected)] ?? null;

  const toggle = (capability: string) => {
    setSelected((previous) =>
      previous.includes(capability)
        ? previous.filter((entry) => entry !== capability)
        : [...previous, capability],
    );
  };

  return (
    <>
      {/* The form field the server action reads. */}
      <input type="hidden" name="caps" value={selected.join(",")} />

      <div className="capability-choices">
        {capabilities.map((capability) => (
          <label key={capability} className="capability-choice">
            <input
              type="checkbox"
              checked={selected.includes(capability)}
              onChange={() => toggle(capability)}
            />
            <span className="tpx-check-box">
              <svg viewBox="0 0 12 12">
                <path d="M2 6.5L4.5 9L10 3" />
              </svg>
            </span>
            <CapabilityChip id={capability} />
          </label>
        ))}
      </div>
      <p className="dim" style={{ font: "var(--text-small)", margin: 0 }}>
        A connection may be able to do more than you want it doing here —
        unticked capabilities are ignored even if the credential allows them.
      </p>

      {link ? (
        <div className="stack" style={{ gap: "var(--space-2)" }}>
          <a href={link.url} target="_blank" rel="noreferrer">
            <Button variant="secondary" style={{ width: "100%" }}>
              <ExternalLink size={14} strokeWidth={1.5} />
              {link.prefilled
                ? `Create a pre-scoped token at ${connectorName}`
                : `Open ${connectorName}`}
            </Button>
          </a>
          {link.prefilled ? (
            <Badge tone="accent">scopes prefilled from your selection</Badge>
          ) : null}
          {link.note ? (
            <span className="dim" style={{ font: "var(--text-small)" }}>
              {link.note}
            </span>
          ) : null}
        </div>
      ) : null}

      {instructions && instructions.length > 0 ? (
        <ul
          className="dim"
          style={{ font: "var(--text-small)", margin: 0, paddingLeft: 18 }}
        >
          {instructions.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}

      {rotationNote ? (
        <p className="dim" style={{ font: "var(--text-small)", margin: 0 }}>
          {rotationNote}
        </p>
      ) : null}
    </>
  );
}
