/**
 * Core schemas for git_transport (T1 — the Git wire protocol is a real
 * cross-vendor standard, and every host speaks it).
 *
 * The capability is deliberately narrow: enumerate the repositories a
 * credential can reach, and hand back everything needed to fetch one over
 * the wire. Pull requests, issues, and Actions are repo *hosting* (T2) and
 * belong to a different capability — mixing them here would make the
 * contract unimplementable by a bare remote.
 */

import { z } from "zod";

/**
 * A repository as every host describes one. `fullName` is the natural key
 * within an account (`Bytestorm5/Trusplex`); it is NOT unique across
 * accounts, which is why projects are keyed by connection as well
 * (`GitHub1/Bytestorm5/Trusplex`) and resources are addressed by URN.
 */
export const gitRepositoryCoreSchema = z.object({
  /** `owner/name` as the host spells it. */
  fullName: z.string().min(1),
  /** Owning user or organisation. Empty for bare remotes that have none. */
  owner: z.string(),
  name: z.string().min(1),
  /** Short branch name (`main`), null when the repository is empty. */
  defaultBranch: z.string().nullable(),
  /** HTTPS remote for the wire protocol — what a clone would use. */
  cloneUrl: z.string().min(1),
  visibility: z.enum(["public", "private", "internal", "unknown"]),
  description: z.string().nullable(),
  /** Human-facing page, null for a bare remote. */
  webUrl: z.string().nullable(),
  archived: z.boolean(),
  /** ISO-8601, null when the host does not disclose it. */
  lastPushedAt: z.string().nullable(),
});
export type GitRepositoryCore = z.infer<typeof gitRepositoryCoreSchema>;

/** A ref as advertised by `git-upload-pack` (RFC-less but universal). */
export const gitRefSchema = z.object({
  /** Fully-qualified: `refs/heads/main`. */
  name: z.string().min(1),
  /** `main`, `v1.2.0` — the name with its `refs/heads/`|`refs/tags/` prefix removed. */
  shortName: z.string().min(1),
  kind: z.enum(["branch", "tag", "other"]),
  /** SHA-1 (40 hex) or SHA-256 (64 hex) object id. */
  oid: z.string().regex(/^[0-9a-f]{40}([0-9a-f]{24})?$/, "not an object id"),
  /** For annotated tags: the commit the tag resolves to (`^{}`). */
  peeled: z.string().nullable(),
});
export type GitRef = z.infer<typeof gitRefSchema>;

/**
 * A fetch-ready remote. `headers` CARRIES CREDENTIALS — it exists so the
 * engine can drive `git fetch`/`git-upload-pack` without ever seeing the
 * vault. Never persist it, never audit it, never render it.
 */
export interface GitRemote {
  /** The URL a clone would use. */
  readonly url: string;
  /** `{url}/info/refs?service=git-upload-pack` — the wire entry point. */
  readonly refsUrl: string;
  /** Authorization and any host-required headers. Secret. */
  readonly headers: Readonly<Record<string, string>>;
}
