import type * as React from "react";

/** Surface container: 10px radius, 1px border, shadow only in light theme. */
export interface CardProps {
  /** Optional header title (Archivo 600 16px). */
  title?: string;
  /** Header-right controls (buttons, badges). */
  actions?: React.ReactNode;
  /** Remove body padding — for tables and lists that run edge to edge. */
  flush?: boolean;
  children?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export function Card({ title, actions, flush, children, className = "", ...rest }: CardProps) {
  return (
    <section className={`tpx-card ${flush ? "tpx-card--flush" : ""} ${className}`} {...rest}>
      {title || actions ? (
        <header className="tpx-card-head">
          {title ? <h3 className="tpx-card-title">{title}</h3> : <span></span>}
          {actions ? <div style={{ display: "flex", gap: 8 }}>{actions}</div> : null}
        </header>
      ) : null}
      <div className="tpx-card-body">{children}</div>
    </section>
  );
}
