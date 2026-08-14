"use client";

import type * as React from "react";

/** Radio button with inline label; group via shared name. */
export interface RadioProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export function Radio({ label, disabled, className = "", style, ...rest }: RadioProps) {
  return (
    <label className={`tpx-radio ${disabled ? "tpx-radio--disabled" : ""} ${className}`} style={style}>
      <input type="radio" disabled={disabled} {...rest} />
      <span className="tpx-radio-dot"></span>
      {label ? <span>{label}</span> : null}
    </label>
  );
}
