import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
const css = `
.tpx-select-wrap{position:relative;display:inline-flex;width:100%}
.tpx-select{appearance:none;width:100%;height:var(--control-h);padding:0 28px 0 10px;background:var(--surface-page);border:1px solid var(--border-2);border-radius:var(--radius-2);color:var(--text-heading);font:400 13px var(--font-sans);cursor:pointer;transition:border-color var(--dur-1) var(--ease)}
.tpx-select:hover:not(:disabled){border-color:var(--fg-3)}
.tpx-select:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.tpx-select:disabled{opacity:.45;cursor:not-allowed}
.tpx-select-chev{position:absolute;right:9px;top:50%;transform:translateY(-50%);pointer-events:none;color:var(--text-muted);font:400 10px var(--font-mono)}`;
export function Select({ label, hint, options, children, className = "", style, ...rest }) {
  ensureTpxCss("tpx-select-css", css);
  const el = (
    <span className="tpx-select-wrap">
      <select className={`tpx-select ${className}`} {...rest}>
        {options ? options.map((o) => (typeof o === "string" ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>)) : children}
      </select>
      <span className="tpx-select-chev">▾</span>
    </span>
  );
  if (!label && !hint) return el;
  return (
    <label className="tpx-field" style={style}>
      {label ? <span className="tpx-field-label">{label}</span> : null}
      {el}
      {hint ? <span className="tpx-field-hint">{hint}</span> : null}
    </label>
  );
}
