import Link from "next/link";
import { Badge, Button, Card, Checkbox } from "@trusplex/ui";
import { asAccountId } from "@trusplex/kernel";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import { timeAgo } from "@/lib/format";
import {
  importRepositoriesAction,
  removeProjectAction,
  syncProjectAction,
} from "@/lib/actions";

export const dynamic = "force-dynamic";

/**
 * Projects come from repositories, and repositories come from Git
 * connections. The key on every row is `<connection>/<repository>` —
 * `GitHub1/Bytestorm5/Trusplex` — because the repository path alone is
 * ambiguous as soon as a second Git connection exists.
 */
export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{
    connection?: string;
    error?: string;
    saved?: string;
  }>;
}) {
  const { auth, held } = await requireUser();
  const params = await searchParams;
  const eng = await engine();
  await eng.auth.require(auth, "trusplex.projects.read");
  const canManage = held.has("trusplex.projects.manage");

  const projects = eng.bindings.repositoryProjects();
  const importedUrns = new Set(
    projects.map((project) => project.source?.urn ?? ""),
  );
  const connections = eng.git.connections();
  const selectedConnection = params.connection
    ? connections.find((account) => account.id === asAccountId(params.connection!))
    : connections[0];

  const listings = selectedConnection
    ? await eng.git.listRepositories(auth, { accountId: selectedConnection.id })
    : [];
  const listing = listings[0] ?? null;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Projects.</h1>
          <p>
            {projects.length} project{projects.length === 1 ? "" : "s"} ·{" "}
            {connections.length} Git connection
            {connections.length === 1 ? "" : "s"}
          </p>
        </div>
        <Link href="/settings/connections?tab=new&capability=git_transport">
          <Button variant="secondary" size="sm">
            Connect a Git provider
          </Button>
        </Link>
      </div>

      {params.error ? <div className="banner banner--error">{params.error}</div> : null}
      {params.saved ? <div className="banner banner--ok">{params.saved}</div> : null}

      <div className="stack">
        <Card title="Projects." flush>
          <table className="tpx-table">
            <thead>
              <tr>
                <th>Key</th>
                <th>Repository</th>
                <th>Default branch</th>
                <th>Visibility</th>
                <th>Synced</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {projects.length === 0 ? (
                <tr>
                  <td colSpan={6} className="dim">
                    No projects yet. Import a repository from a Git connection
                    below — every connected repository is its own project.
                  </td>
                </tr>
              ) : (
                projects.map((project) => (
                  <tr key={project.id}>
                    <td>
                      <span className="project-key">{project.key}</span>
                    </td>
                    <td className="mono">
                      {project.source?.webUrl ? (
                        <a
                          href={project.source.webUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {project.source.fullName}
                        </a>
                      ) : (
                        (project.source?.fullName ?? "—")
                      )}
                    </td>
                    <td className="mono dim">
                      {project.source?.defaultBranch ?? "—"}
                    </td>
                    <td>
                      <Badge
                        tone={
                          project.source?.visibility === "public"
                            ? "neutral"
                            : "accent"
                        }
                      >
                        {project.source?.visibility ?? "unknown"}
                      </Badge>
                    </td>
                    <td className="dim">
                      {project.source ? timeAgo(project.source.syncedAt) : "—"}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      {canManage ? (
                        <span style={{ display: "inline-flex", gap: 6 }}>
                          <form action={syncProjectAction} style={{ display: "inline" }}>
                            <input type="hidden" name="projectId" value={project.id} />
                            <Button variant="ghost" size="sm" type="submit">
                              Sync
                            </Button>
                          </form>
                          <form action={removeProjectAction} style={{ display: "inline" }}>
                            <input type="hidden" name="projectId" value={project.id} />
                            <Button variant="ghost" size="sm" type="submit">
                              Remove
                            </Button>
                          </form>
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>

        {connections.length === 0 ? (
          <Card title="No Git connections.">
            <p style={{ font: "var(--text-small)", color: "var(--text-body)" }}>
              Projects are based on repositories, and repositories arrive
              through a Git connection — GitHub, or any Git host reachable over
              the wire protocol.
            </p>
            <p style={{ marginTop: "var(--space-3)" }}>
              <Link href="/settings/connections?tab=new&capability=git_transport">
                <Button>Connect a Git provider</Button>
              </Link>
            </p>
          </Card>
        ) : (
          <Card
            title="Import repositories."
            actions={
              connections.length > 1 ? (
                <form method="get" style={{ display: "flex", gap: 8 }}>
                  <select
                    name="connection"
                    className="tpx-select-el"
                    defaultValue={selectedConnection?.id ?? ""}
                  >
                    {connections.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.slug} — {account.label}
                      </option>
                    ))}
                  </select>
                  <Button type="submit" variant="secondary" size="sm">
                    Switch
                  </Button>
                </form>
              ) : undefined
            }
            flush
          >
            {listing?.error ? (
              <p
                className="dim"
                style={{ padding: "var(--space-4)", font: "var(--text-small)" }}
              >
                {listing.connection.label} could not be read: {listing.error}
              </p>
            ) : null}
            {listing && !listing.error ? (
              <form action={importRepositoriesAction}>
                <input
                  type="hidden"
                  name="accountId"
                  value={listing.connection.accountId}
                />
                <div className="repo-rows">
                  {listing.repositories.length === 0 ? (
                    <p
                      className="dim"
                      style={{ padding: "var(--space-4)", font: "var(--text-small)" }}
                    >
                      {listing.connection.label} reaches no repositories.
                    </p>
                  ) : null}
                  {listing.repositories.map((repository) => {
                    const already = importedUrns.has(repository.urn);
                    return (
                      <label key={repository.urn} className="repo-row">
                        <Checkbox
                          name="repository"
                          value={repository.core.fullName}
                          disabled={already || !canManage}
                        />
                        <span className="repo-name">
                          {repository.core.fullName}
                        </span>
                        <span className="repo-meta">
                          <span className="mono">
                            {listing.connection.slug}/{repository.core.fullName}
                          </span>
                          {repository.core.defaultBranch ? (
                            <span className="mono">
                              {repository.core.defaultBranch}
                            </span>
                          ) : null}
                          {already ? <Badge tone="ok">imported</Badge> : null}
                        </span>
                      </label>
                    );
                  })}
                </div>
                {canManage && listing.repositories.length > 0 ? (
                  <div
                    style={{
                      padding: "var(--space-4)",
                      borderTop: "1px solid var(--border-1)",
                      display: "flex",
                      gap: "var(--space-3)",
                      alignItems: "center",
                    }}
                  >
                    <Button type="submit">Import selected</Button>
                    <span className="dim" style={{ font: "var(--text-small)" }}>
                      Each repository becomes its own project, keyed{" "}
                      <span className="mono">
                        {listing.connection.slug}/owner/name
                      </span>
                      .
                    </span>
                  </div>
                ) : null}
              </form>
            ) : null}
          </Card>
        )}
      </div>
    </>
  );
}
