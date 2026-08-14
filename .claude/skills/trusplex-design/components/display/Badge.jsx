import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
const css = `
.tpx-badge{display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 7px;border-radius:var(--radius-1);font:500 11.5px var(--font-sans);border:1px solid transparent}
.tpx-badge--neutral{background:var(--surface-raised);color:var(--text-body)}
.tpx-badge--ok{background:var(--ok-soft);color:var(--ok)}
.tpx-badge--warn{background:var(--warn-soft);color:var(--warn)}
.tpx-badge--danger{background:var(--danger-soft);color:var(--danger)}
.tpx-badge--info{background:var(--info-soft);color:var(--info)}
.tpx-badge--accent{background:var(--accent-soft);color:var(--accent-hover)}
[data-theme="light"] .tpx-badge--accent{color:var(--accent)}`;
export function Badge({ tone = "neutral", children, className = "", ...rest }) {
  ensureTpxCss("tpx-badge-css", css);
  return <span className={`tpx-badge tpx-badge--${tone} ${className}`} {...rest}>{children}</span>;
}
