# Git connections and projects

## The shape

```
Git connection (Provider Account)  →  repositories  →  projects
   GitHub1                              Bytestorm5/Trusplex     GitHub1/Bytestorm5/Trusplex
   GitHub2 (a client's org)             Bytestorm5/Trusplex     GitHub2/Bytestorm5/Trusplex
```

A **Git connection** is where repositories are pulled from. A **connected repository is a project**, and its key names the connection it came through — because the same repository path can be served by a personal account, a client organisation, and a self-hosted mirror, and three projects called `Bytestorm5/Trusplex` would be indistinguishable in the UI, in the audit log, and to an agent.

## Connecting

**Settings → Connections → New connection**, filtered to `git_transport`:

- **GitHub** — a personal access token. Read-only is enough; Trusplex reads repositories and never pushes. The token page opens pre-scoped from the selected capabilities. GitHub Enterprise Server works by setting the API and Git base URLs.
- **Custom Git remote** — any Git host or bare remote over smart HTTPS: self-hosted Gitea, Forgejo, GitLab, or `git-http-backend`. A bare server cannot be asked what it holds, so repositories are named one clone URL per line. **Public remotes need no credential at all.**

Every connection is verified before anything is stored: GitHub by its API identity, a bare remote by probing `git-upload-pack` on the first configured URL.

## Importing

**Projects → Import repositories** lists what each connection can reach, with the key each import would produce. Selecting a repository creates its project; importing the same one twice is a no-op, not a duplicate. Removing a project removes the project — the repository at the host is untouched.

Every import is audited with actor, account, connector, capability, and the repository's URN.

## What the capability guarantees

`git_transport` is T1 because the Git wire protocol is a real cross-vendor standard:

| Verb | GitHub | Custom remote |
|---|---|---|
| `listRepositories` | REST, paginated | the configured URL list |
| `findRepository` / `getRepository` | REST | the configured URL list |
| `listRefs` | `git-upload-pack` | `git-upload-pack` |
| `remoteFor` | clone URL + auth headers | clone URL + auth headers |

Both implementations run the same conformance suite, shipped from `@trusplex/capability-git-transport/testing`. That a bare remote passes it is the check that no vendor API was smuggled into the contract.

Extensions are declared and namespaced: `ext.github.fork`, `ext.github.topics`, `ext.github.permissions`, each with a JSON Schema and a portability annotation. The Custom remote declares none — it reports `visibility: "unknown"` rather than guessing, because a guess here would render as a reassurance nobody checked.
