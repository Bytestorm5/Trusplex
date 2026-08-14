import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
const css = `
.tpx-check{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font:var(--font-body);color:var(--text-body)}
.tpx-check input{position:absolute;opacity:0;width:0;height:0}
.tpx-check-box{width:16px;height:16px;border:1px solid var(--border-2);border-radius:var(--radius-1);background:var(--surface-page);display:inline-flex;align-items:center;justify-content:center;transition:background var(--dur-1) var(--ease),border-color var(--dur-1) var(--ease);flex:none}
.tpx-check-box svg{width:10px;height:10px;stroke:var(--accent-fg);stroke-width:3;fill:none;opacity:0;transition:opacity var(--dur-1) var(--ease)}
.tpx-check:hover .tpx-check-box{border-color:var(--fg-3)}
.tpx-check input:checked + .tpx-check-box{background:var(--accent);border-color:var(--accent)}
.tpx-check input:checked + .tpx-check-box svg{opacity:1}
.tpx-check input:focus-visible + .tpx-check-box{box-shadow:var(--ring)}
.tpx-check--disabled{opacity:.45;cursor:not-allowed}`;
export function Checkbox({ label, disabled, className = "", style, ...rest }) {
  ensureTpxCss("tpx-check-css", css);
  return (
    <label className={`tpx-check ${disabled ? "tpx-check--disabled" : ""} ${className}`} style={style}>
      <input type="checkbox" disabled={disabled} {...rest} />
      <span className="tpx-check-box"><svg viewBox="0 0 12 12"><path d="M2 6.5L4.5 9L10 3" /></svg></span>
      {label ? <span>{label}</span> : null}
    </label>
  );
}
