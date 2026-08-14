import React from "react";
const css = `
.tpx-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:var(--radius-2);font-family:var(--font-sans);font-weight:500;cursor:pointer;border:1px solid transparent;transition:background var(--dur-1) var(--ease),border-color var(--dur-1) var(--ease),color var(--dur-1) var(--ease);white-space:nowrap}
.tpx-btn:focus-visible{outline:none;box-shadow:var(--ring)}
.tpx-btn:active:not(:disabled){transform:translateY(1px)}
.tpx-btn:disabled{opacity:.45;cursor:not-allowed}
.tpx-btn--sm{height:28px;padding:0 10px;font-size:12.5px}
.tpx-btn--md{height:var(--control-h);padding:0 14px;font-size:13px}
.tpx-btn--lg{height:var(--control-h-lg);padding:0 18px;font-size:14px}
.tpx-btn--primary{background:var(--accent);color:var(--accent-fg)}
.tpx-btn--primary:hover:not(:disabled){background:var(--accent-hover)}
.tpx-btn--secondary{background:var(--surface-card);border-color:var(--border-2);color:var(--text-heading)}
.tpx-btn--secondary:hover:not(:disabled){background:var(--surface-raised)}
.tpx-btn--ghost{background:transparent;color:var(--text-body)}
.tpx-btn--ghost:hover:not(:disabled){background:var(--surface-raised);color:var(--text-heading)}
.tpx-btn--danger{background:var(--danger-soft);border-color:var(--danger);color:var(--danger)}
.tpx-btn--danger:hover:not(:disabled){background:var(--danger);color:var(--accent-fg)}
.tpx-btn .tpx-btn-icon{display:inline-flex;width:14px;height:14px}
.tpx-btn .tpx-btn-icon svg{width:14px;height:14px}`;
export function ensureTpxCss(id, text) {
  if (typeof document === "undefined" || document.getElementById(id)) return;
  const s = document.createElement("style"); s.id = id; s.textContent = text; document.head.appendChild(s);
}
export function Button({ variant = "primary", size = "md", icon, children, className = "", ...rest }) {
  ensureTpxCss("tpx-button-css", css);
  return (
    <button className={`tpx-btn tpx-btn--${variant} tpx-btn--${size} ${className}`} {...rest}>
      {icon ? <span className="tpx-btn-icon">{icon}</span> : null}
      {children}
    </button>
  );
}
