"use client";

import type * as React from "react";

/** Underline tabs; active tab gets a 2px violet baseline. */
export interface TabsProps {
  /** Strings or {id,label,count}. */
  items: Array<string | { id: string; label: string; count?: number }>;
  active?: string;
  onChange?: (id: string) => void;
  className?: string;
  style?: React.CSSProperties;
}

export function Tabs({ items, active, onChange, className = "", ...rest }: TabsProps) {
  return (
    <div role="tablist" className={`tpx-tabs ${className}`} {...rest}>
      {items.map((it) => {
        const item: { id: string; label: string; count?: number } = typeof it === "string" ? { id: it, label: it } : it;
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
