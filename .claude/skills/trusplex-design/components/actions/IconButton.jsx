import React from "react";
import { ensureTpxCss } from "./Button.jsx";
const css = `
.tpx-iconbtn{display:inline-flex;align-items:center;justify-content:center;border-radius:var(--radius-2);cursor:pointer;border:1px solid transparent;background:transparent;color:var(--text-muted);transition:background var(--dur-1) var(--ease),color var(--dur-1) var(--ease)}
.tpx-iconbtn:hover:not(:disabled){background:var(--surface-raised);color:var(--text-heading)}
.tpx-iconbtn:focus-visible{outline:none;box-shadow:var(--ring)}
.tpx-iconbtn:disabled{opacity:.45;cursor:not-allowed}
.tpx-iconbtn--secondary{background:var(--surface-card);border-color:var(--border-2);color:var(--text-body)}
.tpx-iconbtn--sm{width:28px;height:28px}.tpx-iconbtn--md{width:32px;height:32px}.tpx-iconbtn--lg{width:40px;height:40px}
.tpx-iconbtn svg{width:15px;height:15px}`;
export function IconButton({ variant = "ghost", size = "md", label, children, className = "", ...rest }) {
  ensureTpxCss("tpx-iconbtn-css", css);
  return (
    <button aria-label={label} title={label} className={`tpx-iconbtn tpx-iconbtn--${variant} tpx-iconbtn--${size} ${className}`} {...rest}>
      {children}
    </button>
  );
}
