/** A capability id chip (`dns`, `object_storage`) with optional provider + tier. */
export interface CapabilityChipProps {
  /** Lowercase snake_case capability id, e.g. "dns", "email_sending". */
  id: string;
  tier?: 1 | 2 | 3 | 4;
  /** Bound provider name, e.g. "Cloudflare". */
  provider?: string;
}
export declare function CapabilityChip(props: CapabilityChipProps): JSX.Element;
