import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
const css = `
.tpx-tip{position:relative;display:inline-flex}
.tpx-tip-bubble{position:absolute;bottom:calc(100% + 7px);left:50%;transform:translateX(-50%);background:var(--surface-raised);border:1px solid var(--border-2);color:var(--text-heading);font:400 12px var(--font-sans);padding:5px 9px;border-radius:var(--radius-2);white-space:nowrap;box-shadow:var(--shadow-2);opacity:0;pointer-events:none;transition:opacity var(--dur-1) var(--ease);z-index:50}
.tpx-tip:hover .tpx-tip-bubble,.tpx-tip:focus-within .tpx-tip-bubble{opacity:1}
.tpx-tip-bubble--mono{font:400 11.5px var(--font-mono)}`;
export function Tooltip({ label, mono, children, className = "", ...rest }) {
  ensureTpxCss("tpx-tip-css", css);
  return (
    <span className={`tpx-tip ${className}`} {...rest}>
      {children}
      <span role="tooltip" className={`tpx-tip-bubble ${mono ? "tpx-tip-bubble--mono" : ""}`}>{label}</span>
    </span>
  );
}
