/** Trusplex text wordmark — type-only, Fragment Mono lowercase, the "plex" half in accent.
    Pure inline elements, safe inside <a> links. Ported from guidelines/wordmark.html. */
export interface WordmarkProps {
  /** Font size in px. Defaults to 20. */
  size?: number;
}

export function Wordmark({ size = 20 }: WordmarkProps) {
  return (
    <span className="tpx-wordmark" style={{ fontSize: size }}>trus<b>plex</b></span>
  );
}
