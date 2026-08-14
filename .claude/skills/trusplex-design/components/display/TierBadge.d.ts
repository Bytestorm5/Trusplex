/** Capability tier marker: T1 Normalize, T2 Wrap, T3 Passthrough, T4 Capture. */
export interface TierBadgeProps {
  tier: 1 | 2 | 3 | 4;
  /** Show "T2" only, without the tier name. */
  compact?: boolean;
}
export declare function TierBadge(props: TierBadgeProps): JSX.Element;
