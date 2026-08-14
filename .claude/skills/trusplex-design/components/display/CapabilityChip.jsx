import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
import { TierBadge } from "./TierBadge.jsx";
const css = `
.tpx-cap{display:inline-flex;align-items:center;gap:8px;height:24px;padding:0 9px;border-radius:var(--radius-1);background:var(--surface-card);border:1px solid var(--border-1)}
.tpx-cap-id{font:400 12px var(--font-mono);color:var(--text-heading)}
.tpx-cap-provider{font:400 11px var(--font-sans);color:var(--text-muted)}`;
export function CapabilityChip({ id, tier, provider, className = "", ...rest }) {
  ensureTpxCss("tpx-cap-css", css);
  return (
    <span className={`tpx-cap ${className}`} {...rest}>
      <span className="tpx-cap-id">{id}</span>
      {provider ? <span className="tpx-cap-provider">{provider}</span> : null}
      {tier ? <TierBadge tier={tier} compact /> : null}
    </span>
  );
}
