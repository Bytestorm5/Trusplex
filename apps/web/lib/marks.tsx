import type { ReactNode } from "react";
import { Cloud, Fingerprint, GitBranch, Globe, ShieldCheck } from "lucide-react";

/**
 * `catalog.icon` ids → a glyph. No vendor logos are bundled: an
 * approximate trace of someone's brand is worse than the design system's
 * monogram, so only genuinely generic marks get a glyph and everything
 * else falls back. A connection that has a real logo carries it as an
 * image URL instead.
 */
const GLYPHS: Record<string, ReactNode> = {
  git: <GitBranch size={15} strokeWidth={1.5} />,
  oidc: <Fingerprint size={15} strokeWidth={1.5} />,
  cloudflare: <Cloud size={15} strokeWidth={1.5} />,
  identity: <ShieldCheck size={15} strokeWidth={1.5} />,
  dns: <Globe size={15} strokeWidth={1.5} />,
};

export function markGlyph(icon: string | undefined): ReactNode | undefined {
  return icon ? GLYPHS[icon] : undefined;
}
