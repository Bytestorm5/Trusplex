/** 8px status dot with optional label and live pulse ring. */
export interface StatusDotProps {
  status?: "ok" | "warn" | "danger" | "info" | "idle";
  /** Animated ring — reserve for genuinely live states (uptime checks, running agents). */
  pulse?: boolean;
  label?: string;
}
export declare function StatusDot(props: StatusDotProps): JSX.Element;
