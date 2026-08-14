import React from "react";
import { ensureTpxCss } from "../actions/Button.jsx";
const css = `
.tpx-tabs{display:flex;gap:2px;border-bottom:1px solid var(--border-1)}
.tpx-tab{all:unset;cursor:pointer;padding:8px 12px;font:500 13px var(--font-sans);color:var(--text-muted);border-bottom:2px solid transparent;margin-bottom:-1px;transition:color var(--dur-1) var(--ease)}
.tpx-tab:hover{color:var(--text-heading)}
.tpx-tab:focus-visible{box-shadow:var(--ring);border-radius:var(--radius-1)}
.tpx-tab--active{color:var(--text-heading);border-bottom-color:var(--accent)}
.tpx-tab-count{font:400 11px var(--font-mono);color:var(--text-muted);margin-left:6px}`;
export function Tabs({ items, active, onChange, className = "", ...rest }) {
  ensureTpxCss("tpx-tabs-css", css);
  return (
    <div role="tablist" className={`tpx-tabs ${className}`} {...rest}>
      {items.map((it) => {
        const item = typeof it === "string" ? { id: it, label: it } : it;
        return (
          <button key={item.id} role="tab" aria-selected={active === item.id} className={`tpx-tab ${active === item.id ? "tpx-tab--active" : ""}`} onClick={() => onChange && onChange(item.id)}>
            {item.label}
            {item.count != null ? <span className="tpx-tab-count">{item.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
