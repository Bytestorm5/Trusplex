import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
const css = `
.tpx-tag{display:inline-flex;align-items:center;gap:6px;height:22px;padding:0 8px;border-radius:var(--radius-1);background:var(--surface-card);border:1px solid var(--border-1);color:var(--text-body);font:400 12px var(--font-sans)}
.tpx-tag--mono{font:400 11.5px var(--font-mono)}
.tpx-tag-x{all:unset;cursor:pointer;color:var(--text-muted);font:400 12px var(--font-mono);line-height:1}
.tpx-tag-x:hover{color:var(--danger)}`;
export function Tag({ mono, onRemove, children, className = "", ...rest }) {
  ensureTpxCss("tpx-tag-css", css);
  return (
    <span className={`tpx-tag ${mono ? "tpx-tag--mono" : ""} ${className}`} {...rest}>
      {children}
      {onRemove ? <button className="tpx-tag-x" aria-label="Remove" onClick={onRemove}>×</button> : null}
    </span>
  );
}
