import type * as React from "react";

/** Truss motif: 1px hairline divider with 6px node dots, accent dot at the far end —
    the only decorative device. Ported from guidelines/structural-rule.html. */
export interface StructuralRuleProps {
  className?: string;
  style?: React.CSSProperties;
}

export function StructuralRule({ className = "", style }: StructuralRuleProps) {
  return (
    <div className={`tpx-rule ${className}`} style={style} role="separator">
      <i className="a"></i>
      <i className="b"></i>
      <i className="c"></i>
    </div>
  );
}
