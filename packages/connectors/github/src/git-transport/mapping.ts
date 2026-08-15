/**
 * Provider shape ↔ Core. Everything GitHub-specific about a repository's
 * JSON lives here; the capability's Core schema is what the rest of the
 * system sees.
 */

import type { GitRepositoryCore } from "@trusplex/capability-git-transport";

export interface GitHubRepository {
  id?: number;
  name?: string;
  full_name?: string;
  owner?: { login?: string; type?: string };
  private?: boolean;
  visibility?: string;
  description?: string | null;
  default_branch?: string;
  clone_url?: string;
  html_url?: string;
  archived?: boolean;
  fork?: boolean;
  topics?: string[];
  pushed_at?: string | null;
  permissions?: { admin?: boolean; push?: boolean; pull?: boolean };
}

/**
 * GitHub reports `visibility` on newer endpoints and only `private` on
 * older ones; Enterprise adds `internal`. Map what is there, and say
 * `unknown` rather than guessing "public" — a wrong guess here would be
 * rendered as a reassurance.
 */
function visibilityOf(repository: GitHubRepository): GitRepositoryCore["visibility"] {
  const declared = repository.visibility?.toLowerCase();
  if (declared === "public" || declared === "private" || declared === "internal") {
    return declared;
  }
  if (typeof repository.private === "boolean") {
    return repository.private ? "private" : "public";
  }
  return "unknown";
}

export function toCore(repository: GitHubRepository): GitRepositoryCore {
  const owner = repository.owner?.login ?? "";
  const name = repository.name ?? "";
  const fullName = repository.full_name ?? (owner ? `${owner}/${name}` : name);
  return {
    fullName,
    owner,
    name,
    // A repository with no commits reports its configured default branch
    // anyway; an empty string means there is genuinely nothing to fetch.
    defaultBranch: repository.default_branch ? repository.default_branch : null,
    cloneUrl: repository.clone_url ?? "",
    visibility: visibilityOf(repository),
    description: repository.description ?? null,
    webUrl: repository.html_url ?? null,
    archived: repository.archived ?? false,
    lastPushedAt: repository.pushed_at ?? null,
  };
}

/** Declared `ext.github.*` values for a repository. */
export function toExtensions(
  repository: GitHubRepository,
): Record<string, unknown> {
  return {
    "ext.github.fork": repository.fork ?? false,
    "ext.github.topics": repository.topics ?? [],
    "ext.github.permissions": {
      admin: repository.permissions?.admin ?? false,
      push: repository.permissions?.push ?? false,
      pull: repository.permissions?.pull ?? false,
    },
  };
}

/** `owner/name`, validated enough to be safe in a URL path. */
export function splitFullName(
  fullName: string,
): { owner: string; name: string } | null {
  const parts = fullName.split("/").filter((part) => part.length > 0);
  if (parts.length !== 2) return null;
  const [owner, name] = parts as [string, string];
  if (!/^[A-Za-z0-9._-]+$/.test(owner) || !/^[A-Za-z0-9._-]+$/.test(name)) {
    return null;
  }
  return { owner, name };
}
