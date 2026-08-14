import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
const css = `
.tpx-dot{display:inline-flex;align-items:center;gap:7px;font:var(--text-small);color:var(--text-body)}
.tpx-dot-i{width:8px;height:8px;border-radius:999px;flex:none;position:relative}
.tpx-dot-i--pulse::after{content:"";position:absolute;inset:-3px;border-radius:999px;border:1px solid currentColor;opacity:0;animation:tpxPulse 2s var(--ease) infinite}
@keyframes tpxPulse{0%{transform:scale(.6);opacity:.8}70%{transform:scale(1.4);opacity:0}100%{opacity:0}}`;
const COLORS = { ok: "var(--ok)", warn: "var(--warn)", danger: "var(--danger)", info: "var(--info)", idle: "var(--fg-3)" };
export function StatusDot({ status = "ok", pulse, label, className = "", ...rest }) {
  ensureTpxCss("tpx-dot-css", css);
  return (
    <span className={`tpx-dot ${className}`} {...rest}>
      <span className={`tpx-dot-i ${pulse ? "tpx-dot-i--pulse" : ""}`} style={{ background: COLORS[status], color: COLORS[status] }}></span>
      {label ? <span>{label}</span> : null}
    </span>
  );
}
