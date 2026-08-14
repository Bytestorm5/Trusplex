"use client";

import type * as React from "react";

/** Primary action control. */
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual weight. One primary per view. */
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  /** Optional leading icon (a 14px SVG element, e.g. Lucide). */
  icon?: React.ReactNode;
}

export function Button({ variant = "primary", size = "md", icon, children, className = "", ...rest }: ButtonProps) {
  return (
    <button className={`tpx-btn tpx-btn--${variant} tpx-btn--${size} ${className}`} {...rest}>
      {icon ? <span className="tpx-btn-icon">{icon}</span> : null}
      {children}
    </button>
  );
}
