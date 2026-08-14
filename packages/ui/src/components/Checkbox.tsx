"use client";

import type * as React from "react";

/** Checkbox with inline label. */
export interface CheckboxProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export function Checkbox({ label, disabled, className = "", style, ...rest }: CheckboxProps) {
  return (
    <label className={`tpx-check ${disabled ? "tpx-check--disabled" : ""} ${className}`} style={style}>
      <input type="checkbox" disabled={disabled} {...rest} />
      <span className="tpx-check-box"><svg viewBox="0 0 12 12"><path d="M2 6.5L4.5 9L10 3" /></svg></span>
      {label ? <span>{label}</span> : null}
    </label>
  );
}
