import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
const css = `
.tpx-dialog-scrim{position:fixed;inset:0;background:var(--scrim);display:flex;align-items:center;justify-content:center;z-index:100;animation:tpxFadeIn var(--dur-2) var(--ease)}
.tpx-dialog{width:min(480px,calc(100vw - 48px));background:var(--surface-card);border:1px solid var(--border-2);border-radius:var(--radius-3);box-shadow:var(--shadow-3);animation:tpxDialogIn var(--dur-3) var(--ease)}
.tpx-dialog-head{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid var(--border-1)}
.tpx-dialog-title{font:var(--text-h3);color:var(--text-heading)}
.tpx-dialog-x{all:unset;cursor:pointer;color:var(--text-muted);font:400 14px var(--font-mono);padding:2px 6px;border-radius:var(--radius-1)}
.tpx-dialog-x:hover{color:var(--text-heading);background:var(--surface-raised)}
.tpx-dialog-body{padding:18px;font:var(--font-body);color:var(--text-body)}
.tpx-dialog-foot{display:flex;justify-content:flex-end;gap:8px;padding:14px 18px;border-top:1px solid var(--border-1)}
@keyframes tpxFadeIn{from{opacity:0}}
@keyframes tpxDialogIn{from{opacity:0;transform:translateY(8px)}}`;
export function Dialog({ open, title, onClose, footer, children }) {
  ensureTpxCss("tpx-dialog-css", css);
  if (!open) return null;
  return (
    <div className="tpx-dialog-scrim" onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className="tpx-dialog" role="dialog" aria-modal="true">
        <header className="tpx-dialog-head">
          <span className="tpx-dialog-title">{title}</span>
          {onClose ? <button className="tpx-dialog-x" aria-label="Close" onClick={onClose}>✕</button> : null}
        </header>
        <div className="tpx-dialog-body">{children}</div>
        {footer ? <footer className="tpx-dialog-foot">{footer}</footer> : null}
      </div>
    </div>
  );
}
