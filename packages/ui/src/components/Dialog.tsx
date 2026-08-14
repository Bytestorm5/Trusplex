"use client";

import type * as React from "react";

/** Modal dialog — the mandatory gate for destructive or linked writes. */
export interface DialogProps {
  open: boolean;
  title?: string;
  onClose?: () => void;
  /** Right-aligned action row, typically [secondary Cancel, primary/danger Confirm]. */
  footer?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export function Dialog({ open, title, onClose, footer, children, className = "", style }: DialogProps) {
  if (!open) return null;
  return (
    <div className={`tpx-dialog-scrim ${className}`} style={style} onClick={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className="tpx-dialog" role="dialog" aria-modal="true">
        <header className="tpx-dialog-head">
          <span className="tpx-dialog-title">{title}</span>
          {onClose ? <button className="tpx-dialog-x" aria-label="Close" onClick={onClose}>✕</button> : null}
        </header>
        <div className="tpx-dialog-body">{children}</div>
        {footer ? <footer className="tpx-dialog-foot">{footer}</footer> : null}
      </div>
    </div>
  );
}
