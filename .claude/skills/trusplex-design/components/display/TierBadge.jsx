import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
const css = `
.tpx-tier{display:inline-flex;align-items:center;gap:6px;height:20px;padding:0 7px;border-radius:var(--radius-1);font:400 11px var(--font-mono)}
.tpx-tier--1{background:var(--t1-soft);color:var(--t1)}
.tpx-tier--2{background:var(--t2-soft);color:var(--t2)}
.tpx-tier--3{background:var(--t3-soft);color:var(--t3)}
.tpx-tier--4{background:var(--t4-soft);color:var(--t4)}
[data-theme="light"] .tpx-tier--4{color:var(--accent)}`;
const NAMES = { 1: "Normalize", 2: "Wrap", 3: "Passthrough", 4: "Capture" };
export function TierBadge({ tier = 1, compact, className = "", ...rest }) {
  ensureTpxCss("tpx-tier-css", css);
  return (
    <span className={`tpx-tier tpx-tier--${tier} ${className}`} title={`T${tier} — ${NAMES[tier]}`} {...rest}>
      T{tier}{compact ? null : <span> {NAMES[tier]}</span>}
    </span>
  );
}
