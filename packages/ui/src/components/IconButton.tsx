"use client";

import type * as React from "react";

/** Square icon-only button; always carries an accessible label. */
export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "ghost" | "secondary";
  size?: "sm" | "md" | "lg";
  /** Required accessible name (also the tooltip title). */
  label: string;
  /** The icon element (a 15px SVG, e.g. Lucide). */
  children: React.ReactNode;
}

export function IconButton({ variant = "ghost", size = "md", label, children, className = "", ...rest }: IconButtonProps) {
  return (
    <button aria-label={label} title={label} className={`tpx-iconbtn tpx-iconbtn--${variant} tpx-iconbtn--${size} ${className}`} {...rest}>
      {children}
    </button>
  );
}
