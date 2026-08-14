import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
const css = `
.tpx-switch{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font:var(--font-body);color:var(--text-body)}
.tpx-switch input{position:absolute;opacity:0;width:0;height:0}
.tpx-switch-track{width:32px;height:18px;border-radius:999px;background:var(--border-2);position:relative;transition:background var(--dur-1) var(--ease);flex:none}
.tpx-switch-track::after{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:999px;background:var(--fg-1);transition:transform var(--dur-1) var(--ease)}
.tpx-switch input:checked + .tpx-switch-track{background:var(--accent)}
.tpx-switch input:checked + .tpx-switch-track::after{transform:translateX(14px);background:var(--accent-fg)}
.tpx-switch input:focus-visible + .tpx-switch-track{box-shadow:var(--ring)}
.tpx-switch--disabled{opacity:.45;cursor:not-allowed}`;
export function Switch({ label, disabled, className = "", style, ...rest }) {
  ensureTpxCss("tpx-switch-css", css);
  return (
    <label className={`tpx-switch ${disabled ? "tpx-switch--disabled" : ""} ${className}`} style={style}>
      <input type="checkbox" role="switch" disabled={disabled} {...rest} />
      <span className="tpx-switch-track"></span>
      {label ? <span>{label}</span> : null}
    </label>
  );
}
