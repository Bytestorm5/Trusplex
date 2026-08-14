"use client";

import type * as React from "react";

/** Hover/focus tooltip above the wrapped element. */
export interface TooltipProps {
  label: string;
  /** Fragment Mono — for raw values and ids. */
  mono?: boolean;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export function Tooltip({ label, mono, children, className = "", ...rest }: TooltipProps) {
  return (
    <span className={`tpx-tip ${className}`} {...rest}>
      {children}
      <span role="tooltip" className={`tpx-tip-bubble ${mono ? "tpx-tip-bubble--mono" : ""}`}>{label}</span>
    </span>
  );
}
