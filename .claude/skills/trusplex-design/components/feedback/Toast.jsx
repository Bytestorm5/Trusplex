import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
import { StatusDot } from "../display/StatusDot.jsx";
const css = `
.tpx-toast{display:flex;align-items:flex-start;gap:10px;width:340px;background:var(--surface-raised);border:1px solid var(--border-2);border-radius:var(--radius-2);padding:12px 14px;box-shadow:var(--shadow-2);animation:tpxToastIn var(--dur-2) var(--ease)}
.tpx-toast-title{font:600 13px var(--font-sans);color:var(--text-heading)}
.tpx-toast-desc{font:var(--text-small);color:var(--text-body);margin-top:2px}
.tpx-toast-x{all:unset;cursor:pointer;color:var(--text-muted);font:400 13px var(--font-mono);margin-left:auto;padding:0 2px}
.tpx-toast-x:hover{color:var(--text-heading)}
@keyframes tpxToastIn{from{opacity:0;transform:translateY(6px)}}`;
export function Toast({ tone = "info", title, description, onDismiss, className = "", ...rest }) {
  ensureTpxCss("tpx-toast-css", css);
  return (
    <div role="status" className={`tpx-toast ${className}`} {...rest}>
      <span style={{ paddingTop: 3 }}><StatusDot status={tone} /></span>
      <div>
        <div className="tpx-toast-title">{title}</div>
        {description ? <div className="tpx-toast-desc">{description}</div> : null}
      </div>
      {onDismiss ? <button className="tpx-toast-x" aria-label="Dismiss" onClick={onDismiss}>✕</button> : null}
    </div>
  );
}
