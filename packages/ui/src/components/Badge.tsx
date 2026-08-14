import type * as React from "react";

/** Status label: soft wash background, colored text. */
export interface BadgeProps {
  tone?: "neutral" | "ok" | "warn" | "danger" | "info" | "accent";
  children?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export function Badge({ tone = "neutral", children, className = "", ...rest }: BadgeProps) {
  return <span className={`tpx-badge tpx-badge--${tone} ${className}`} {...rest}>{children}</span>;
}
