import type * as React from "react";
import { TierBadge } from "./TierBadge";

/** A capability id chip (`dns`, `object_storage`) with optional provider + tier. */
export interface CapabilityChipProps {
  /** Lowercase snake_case capability id, e.g. "dns", "email_sending". */
  id: string;
  tier?: 1 | 2 | 3 | 4;
  /** Bound provider name, e.g. "Cloudflare". */
  provider?: string;
  className?: string;
  style?: React.CSSProperties;
}

export function CapabilityChip({ id, tier, provider, className = "", ...rest }: CapabilityChipProps) {
  return (
    <span className={`tpx-cap ${className}`} {...rest}>
      <span className="tpx-cap-id">{id}</span>
      {provider ? <span className="tpx-cap-provider">{provider}</span> : null}
      {tier ? <TierBadge tier={tier} compact /> : null}
    </span>
  );
}
