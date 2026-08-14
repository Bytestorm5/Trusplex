import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
const css = `
.tpx-card{background:var(--surface-card);border:1px solid var(--border-1);border-radius:var(--radius-3);box-shadow:var(--shadow-1)}
.tpx-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid var(--border-1)}
.tpx-card-title{font:var(--text-h3);color:var(--text-heading)}
.tpx-card-body{padding:16px}
.tpx-card--flush .tpx-card-body{padding:0}`;
export function Card({ title, actions, flush, children, className = "", ...rest }) {
  ensureTpxCss("tpx-card-css", css);
  return (
    <section className={`tpx-card ${flush ? "tpx-card--flush" : ""} ${className}`} {...rest}>
      {title || actions ? (
        <header className="tpx-card-head">
          {title ? <h3 className="tpx-card-title">{title}</h3> : <span></span>}
          {actions ? <div style={{ display: "flex", gap: 8 }}>{actions}</div> : null}
        </header>
      ) : null}
      <div className="tpx-card-body">{children}</div>
    </section>
  );
}
