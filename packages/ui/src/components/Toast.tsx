"use client";

import type * as React from "react";
import { StatusDot } from "./StatusDot";

/** Transient notification card; stack bottom-right. */
export interface ToastProps {
  tone?: "ok" | "warn" | "danger" | "info";
  title: string;
  description?: string;
  onDismiss?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export function Toast({ tone = "info", title, description, onDismiss, className = "", ...rest }: ToastProps) {
  return (
    <div role="status" className={`tpx-toast ${className}`} {...rest}>
      <span style={{ paddingTop: 3 }}><StatusDot status={tone} /></span>
      <div>
        <div className="tpx-toast-title">{title}</div>
        {description ? <div className="tpx-toast-desc">{description}</div> : null}
      </div>
      {onDismiss ? <button className="tpx-toast-x" aria-label="Dismiss" onClick={onDismiss}>✕</button> : null}
    </div>
  );
}
