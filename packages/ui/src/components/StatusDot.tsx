import type * as React from "react";

/** 8px status dot with optional label and live pulse ring. */
export interface StatusDotProps {
  status?: "ok" | "warn" | "danger" | "info" | "idle";
  /** Animated ring — reserve for genuinely live states (uptime checks, running agents). */
  pulse?: boolean;
  label?: string;
  className?: string;
  style?: React.CSSProperties;
}

const COLORS: Record<"ok" | "warn" | "danger" | "info" | "idle", string> = {
  ok: "var(--ok)",
  warn: "var(--warn)",
  danger: "var(--danger)",
  info: "var(--info)",
  idle: "var(--fg-3)",
};

export function StatusDot({ status = "ok", pulse, label, className = "", ...rest }: StatusDotProps) {
  return (
    <span className={`tpx-dot ${className}`} {...rest}>
      <span className={`tpx-dot-i ${pulse ? "tpx-dot-i--pulse" : ""}`} style={{ background: COLORS[status], color: COLORS[status] }}></span>
      {label ? <span>{label}</span> : null}
    </span>
  );
}
