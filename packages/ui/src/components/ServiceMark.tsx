"use client";

import type * as React from "react";

/**
 * The mark beside a service name in the connections catalog.
 *
 * Three sources, in order: an operator- or manifest-supplied image URL, a
 * glyph the caller passes in, or a monogram drawn from the name. There is
 * no bundled set of vendor logos — an approximate trace of someone's brand
 * is worse than a clean monogram, and identity providers carry a real logo
 * through the image URL their connection configures.
 */
export interface ServiceMarkProps {
  /** Display name — the monogram and the alt text come from it. */
  name: string;
  /** Image URL, when one is configured. */
  src?: string | null;
  /** Glyph to render instead of a monogram (a Lucide icon, typically). */
  glyph?: React.ReactNode;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Two characters, always, and distinguishing where it matters: `GitHub` →
 * `GH` and `GitLab` → `GL`, because a monogram that renders both as `GI`
 * is worse than no mark at all.
 */
function monogramOf(name: string): string {
  const words = name.trim().split(/[\s_-]+/).filter(Boolean);
  if (words.length === 0) return "??";
  if (words.length > 1) {
    return `${words[0]![0]!}${words[1]![0]!}`.toUpperCase();
  }
  const word = words[0]!;
  // An internal capital or digit is the vendor's own second syllable.
  const internal = /[A-Z0-9]/.exec(word.slice(1));
  return `${word[0]!}${internal?.[0] ?? word[1] ?? word[0]!}`.toUpperCase();
}

export function ServiceMark({
  name,
  src,
  glyph,
  size = 28,
  className = "",
  style,
}: ServiceMarkProps) {
  const dimensions = { width: size, height: size, ...style };
  if (src) {
    return (
      <span className={`tpx-mark tpx-mark--image ${className}`} style={dimensions}>
        {/* A plain img: the design system ships no framework, and a mark
            configured as a URL is exactly what it says it is. */}
        <img src={src} alt="" aria-hidden="true" />
      </span>
    );
  }
  if (glyph) {
    return (
      <span className={`tpx-mark ${className}`} style={dimensions} aria-hidden="true">
        {glyph}
      </span>
    );
  }
  return (
    <span
      className={`tpx-mark tpx-mark--monogram ${className}`}
      style={dimensions}
      aria-hidden="true"
    >
      {monogramOf(name)}
    </span>
  );
}
