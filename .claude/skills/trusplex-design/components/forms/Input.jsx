import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
const css = `
.tpx-field{display:flex;flex-direction:column;gap:6px}
.tpx-field-label{font:var(--text-label);letter-spacing:var(--tracking-label);text-transform:uppercase;color:var(--text-muted)}
.tpx-input{height:var(--control-h);padding:0 10px;background:var(--surface-page);border:1px solid var(--border-2);border-radius:var(--radius-2);color:var(--text-heading);font:400 13px var(--font-sans);transition:border-color var(--dur-1) var(--ease)}
.tpx-input::placeholder{color:var(--text-muted)}
.tpx-input:hover:not(:disabled){border-color:var(--fg-3)}
.tpx-input:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.tpx-input:disabled{opacity:.45;cursor:not-allowed}
.tpx-input--mono{font:var(--font-code)}
.tpx-input--error{border-color:var(--danger)}
.tpx-input--error:focus{border-color:var(--danger);box-shadow:0 0 0 3px var(--danger-soft)}
.tpx-field-hint{font:var(--text-small);color:var(--text-muted)}
.tpx-field-error{font:var(--text-small);color:var(--danger)}`;
export function Input({ label, hint, error, mono, className = "", style, ...rest }) {
  ensureTpxCss("tpx-input-css", css);
  const input = <input className={`tpx-input ${mono ? "tpx-input--mono" : ""} ${error ? "tpx-input--error" : ""} ${className}`} {...rest} />;
  if (!label && !hint && !error) return input;
  return (
    <label className="tpx-field" style={style}>
      {label ? <span className="tpx-field-label">{label}</span> : null}
      {input}
      {error ? <span className="tpx-field-error">{error}</span> : hint ? <span className="tpx-field-hint">{hint}</span> : null}
    </label>
  );
}
