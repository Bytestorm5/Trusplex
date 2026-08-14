"use client";

import type * as React from "react";

/** On/off toggle for immediate state (capability toggles, proxied flags). */
export interface SwitchProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export function Switch({ label, disabled, className = "", style, ...rest }: SwitchProps) {
  return (
    <label className={`tpx-switch ${disabled ? "tpx-switch--disabled" : ""} ${className}`} style={style}>
      <input type="checkbox" role="switch" disabled={disabled} {...rest} />
      <span className="tpx-switch-track"></span>
      {label ? <span>{label}</span> : null}
    </label>
  );
}
