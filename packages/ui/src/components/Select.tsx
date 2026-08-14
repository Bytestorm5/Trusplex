"use client";

import type * as React from "react";

/** Native select styled to match Input. */
export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  /** Convenience list; strings or {value,label}. Alternatively pass <option> children. */
  options?: Array<string | { value: string; label: string }>;
}

export function Select({ label, hint, options, children, className = "", style, ...rest }: SelectProps) {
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
