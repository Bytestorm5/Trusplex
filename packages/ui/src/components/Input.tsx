"use client";

import type * as React from "react";

/** Single-line text input with optional label, hint and error. */
export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  /** Uppercase mono micro-label rendered above the field. */
  label?: string;
  hint?: string;
  /** Error message; replaces hint and colors the border. */
  error?: string;
  /** Render the value in Fragment Mono — use for record values, tokens, hostnames. */
  mono?: boolean;
}

export function Input({ label, hint, error, mono, className = "", style, ...rest }: InputProps) {
  const input = <input className={`tpx-input ${mono ? "tpx-input--mono" : ""} ${error ? "tpx-input--error" : ""} ${className}`} {...rest} />;
  if (!label && !hint && !error) return input;
  return (
    <label className="tpx-field" style={style}>
      {label ? <span className="tpx-field-label">{label}</span> : null}
      {input}
      {error ? <span className="tpx-field-error">{error}</span> : hint ? <span className="tpx-field-hint">{hint}</span> : null}
    </label>
  );
}
