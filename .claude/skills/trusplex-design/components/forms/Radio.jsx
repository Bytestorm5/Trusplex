import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
const css = `
.tpx-radio{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font:var(--font-body);color:var(--text-body)}
.tpx-radio input{position:absolute;opacity:0;width:0;height:0}
.tpx-radio-dot{width:16px;height:16px;border:1px solid var(--border-2);border-radius:999px;background:var(--surface-page);display:inline-flex;align-items:center;justify-content:center;transition:border-color var(--dur-1) var(--ease);flex:none}
.tpx-radio-dot::after{content:"";width:8px;height:8px;border-radius:999px;background:var(--accent);transform:scale(0);transition:transform var(--dur-1) var(--ease)}
.tpx-radio:hover .tpx-radio-dot{border-color:var(--fg-3)}
.tpx-radio input:checked + .tpx-radio-dot{border-color:var(--accent)}
.tpx-radio input:checked + .tpx-radio-dot::after{transform:scale(1)}
.tpx-radio input:focus-visible + .tpx-radio-dot{box-shadow:var(--ring)}
.tpx-radio--disabled{opacity:.45;cursor:not-allowed}`;
export function Radio({ label, disabled, className = "", style, ...rest }) {
  ensureTpxCss("tpx-radio-css", css);
  return (
    <label className={`tpx-radio ${disabled ? "tpx-radio--disabled" : ""} ${className}`} style={style}>
      <input type="radio" disabled={disabled} {...rest} />
      <span className="tpx-radio-dot"></span>
      {label ? <span>{label}</span> : null}
    </label>
  );
}
