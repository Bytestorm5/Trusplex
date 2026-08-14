import type * as React from "react";

/** Removable token chip for filters and lists. */
export interface TagProps {
  /** Fragment Mono — for machine values. */
  mono?: boolean;
  /** Shows an × remove affordance. */
  onRemove?: () => void;
  children?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export function Tag({ mono, onRemove, children, className = "", ...rest }: TagProps) {
  return (
    <span className={`tpx-tag ${mono ? "tpx-tag--mono" : ""} ${className}`} {...rest}>
      {children}
      {onRemove ? <button className="tpx-tag-x" aria-label="Remove" onClick={onRemove}>×</button> : null}
    </span>
  );
}
