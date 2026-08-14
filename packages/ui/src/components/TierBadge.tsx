import type * as React from "react";

/** Capability tier marker: T1 Normalize, T2 Wrap, T3 Passthrough, T4 Capture. */
export interface TierBadgeProps {
  tier: 1 | 2 | 3 | 4;
  /** Show "T2" only, without the tier name. */
  compact?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

const NAMES: Record<1 | 2 | 3 | 4, string> = { 1: "Normalize", 2: "Wrap", 3: "Passthrough", 4: "Capture" };

export function TierBadge({ tier = 1, compact, className = "", ...rest }: TierBadgeProps) {
  return (
    <span className={`tpx-tier tpx-tier--${tier} ${className}`} title={`T${tier} — ${NAMES[tier]}`} {...rest}>
      T{tier}{compact ? null : <span> {NAMES[tier]}</span>}
    </span>
  );
}
