import Link from "next/link";
import { Badge, Button, Card, StatusDot } from "@trusplex/ui";
import { asProjectId } from "@trusplex/kernel";
import type {
  DependencyCapabilityStatus,
  HistoryPoint,
  WatchSourceResult,
} from "@trusplex/engine";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import { timeAgo } from "@/lib/format";
import {
  monitoringNoteAction,
  monitoringRefreshAction,
  unwatchServiceAction,
  watchServiceAction,
} from "@/lib/actions";

export const dynamic = "force-dynamic";

/** The kernel's closed level set → the design system's dot vocabulary. */
const DOT: Record<string, "ok" | "warn" | "danger" | "idle"> = {
  operational: "ok",
  degraded: "warn",
  down: "danger",
  unknown: "idle",
};

const connectionTone = {
  active: "ok",
  degraded: "warn",
  auth_failed: "danger",
  disabled: "neutral",
} as const;

/**
 * The monitoring page: for one project, every service it depends on and
 * every service the operator watches by hand — each with the freshest
 * status the source reported and a free-form note. The goal is one glance
 * in a failure: which layer of the stack is the broken one.
 */
export default async function MonitoringPage({
  searchParams,
}: {
  searchParams: Promise<{
    project?: string;
    find?: string;
    error?: string;
    saved?: string;
  }>;
}) {
  const { auth, held } = await requireUser();
  const params = await searchParams;
  const eng = await engine();

  const projects = eng.bindings.listProjects();
  const project =
    (params.project
      ? projects.find((row) => row.id === params.project)
      : undefined) ?? eng.defaultProject();
  const report = await eng.monitoring.projectMonitoring(
    auth,
    asProjectId(project.id),
  );
  const canWrite = held.has("trusplex.monitoring.write");

  const findTerm = (params.find ?? "").trim();
  const found: WatchSourceResult[] = findTerm
    ? await eng.monitoring.searchWatchable(auth, asProjectId(project.id), findTerm)
    : [];
  const candidates = found.flatMap((source) =>
    source.candidates.map((candidate) => ({ source, candidate })),
  );
  const alreadyWatched = new Set(
    report.watched.map(
      (view) =>
        `${view.monitor.connectorId}:${view.monitor.accountId ?? ""}:${view.monitor.service}`,
    ),
  );

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Monitoring.</h1>
          <p>
            <span className="project-key">{project.key}</span> ·{" "}
            {report.dependencies.length} dependenc
            {report.dependencies.length === 1 ? "y" : "ies"} ·{" "}
            {report.watched.length} watched service
            {report.watched.length === 1 ? "" : "s"} ·{" "}
            {report.certificates.length} certificate
            {report.certificates.length === 1 ? "" : "s"}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {projects.length > 1 ? (
            <form method="get" style={{ display: "flex", gap: 8 }}>
              <select
                name="project"
                className="tpx-select-el"
                defaultValue={project.id}
              >
                {projects.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.key}
                  </option>
                ))}
              </select>
              <Button type="submit" variant="secondary" size="sm">
                Switch
              </Button>
            </form>
          ) : null}
          <form action={monitoringRefreshAction}>
            <input type="hidden" name="projectId" value={project.id} />
            <Button variant="secondary" size="sm" type="submit">
              Check now
            </Button>
          </form>
        </div>
      </div>

      {params.error ? <div className="banner banner--error">{params.error}</div> : null}
      {params.saved ? <div className="banner banner--ok">{params.saved}</div> : null}

      <div className="stack">
        <Card title="Dependencies." flush>
          <table className="tpx-table monitor-table">
            <thead>
              <tr>
                <th style={{ width: "22%" }}>Connection</th>
                <th style={{ width: "11%" }}>Credential</th>
                <th style={{ width: "31%" }}>Reported status</th>
                <th style={{ width: "9%" }}>Checked</th>
                <th style={{ width: "27%" }}>Notes</th>
              </tr>
            </thead>
            <tbody>
              {report.dependencies.length === 0 ? (
                <tr>
                  <td colSpan={5} className="dim">
                    Nothing is bound to this project yet. Dependencies appear
                    here as soon as a{" "}
                    <Link href="/settings/connections">connection</Link> serves
                    one of its capabilities.
                  </td>
                </tr>
              ) : (
                report.dependencies.map((dependency) => (
                  <tr
                    key={dependency.accountId}
                    className={dependency.overall === "down" ? "attn" : ""}
                  >
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <span style={{ color: "var(--text-heading)" }}>
                          {dependency.label}
                        </span>
                        <span className="mono dim">
                          {dependency.slug} · {dependency.connectorId}
                        </span>
                      </div>
                    </td>
                    <td>
                      <Badge tone={connectionTone[dependency.connectionStatus]}>
                        {dependency.connectionStatus.replace("_", " ")}
                      </Badge>
                    </td>
                    <td>
                      <CapabilityStatuses statuses={dependency.capabilities} />
                      <StatusHistory points={dependency.history} />
                    </td>
                    <td className="dim">
                      {dependency.lastCheckedAt
                        ? timeAgo(dependency.lastCheckedAt)
                        : "—"}
                    </td>
                    <td>
                      <NoteCell
                        projectId={project.id}
                        target={`account:${dependency.accountId}`}
                        note={dependency.note}
                        canWrite={canWrite}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>

        <Card title="Watched services." flush>
          <table className="tpx-table monitor-table">
            <thead>
              <tr>
                <th style={{ width: "22%" }}>Service</th>
                <th style={{ width: "26%" }}>Reported status</th>
                <th style={{ width: "13%" }}>Source</th>
                <th style={{ width: "8%" }}>Checked</th>
                <th style={{ width: "23%" }}>Notes</th>
                <th style={{ width: "8%" }}></th>
              </tr>
            </thead>
            <tbody>
              {report.watched.length === 0 ? (
                <tr>
                  <td colSpan={6} className="dim">
                    Nothing watched yet. Add the third parties this project
                    leans on without a connection — or your own product — from
                    the form below.
                  </td>
                </tr>
              ) : (
                report.watched.map((view) => (
                  <tr
                    key={view.monitor.id}
                    className={view.status.level === "down" ? "attn" : ""}
                  >
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        {view.status.url ? (
                          <a href={view.status.url} target="_blank" rel="noreferrer">
                            {view.monitor.name}
                          </a>
                        ) : (
                          <span style={{ color: "var(--text-heading)" }}>
                            {view.monitor.name}
                          </span>
                        )}
                        <span className="mono dim">{view.monitor.service}</span>
                      </div>
                    </td>
                    <td>
                      <StatusDot
                        status={DOT[view.status.level] ?? "idle"}
                        label={view.status.level}
                      />
                      {view.status.summary ? (
                        <div className="dim" style={{ font: "var(--text-small)", marginTop: 2 }}>
                          {view.status.summary}
                        </div>
                      ) : null}
                      <StatusHistory points={view.history} />
                    </td>
                    <td className="dim">{view.sourceLabel}</td>
                    <td className="dim">
                      {view.status.checkedAt ? timeAgo(view.status.checkedAt) : "—"}
                    </td>
                    <td>
                      <NoteCell
                        projectId={project.id}
                        target={`monitor:${view.monitor.id}`}
                        note={view.note}
                        canWrite={canWrite}
                      />
                    </td>
                    <td style={{ textAlign: "right" }}>
                      {canWrite ? (
                        <form action={unwatchServiceAction} style={{ display: "inline" }}>
                          <input type="hidden" name="projectId" value={project.id} />
                          <input type="hidden" name="monitorId" value={view.monitor.id} />
                          <Button variant="ghost" size="sm" type="submit">
                            Remove
                          </Button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>

        <Card title="TLS certificates." flush>
          <table className="tpx-table monitor-table">
            <thead>
              <tr>
                <th style={{ width: "22%" }}>Hostname</th>
                <th style={{ width: "30%" }}>Certificate</th>
                <th style={{ width: "13%" }}>Expires</th>
                <th style={{ width: "13%" }}>Issuer</th>
                <th style={{ width: "8%" }}>Checked</th>
                <th style={{ width: "14%" }}>Notes</th>
              </tr>
            </thead>
            <tbody>
              {report.certificates.length === 0 ? (
                <tr>
                  <td colSpan={6} className="dim">
                    Nothing derives yet. Certificates are watched for every
                    hostname this project&apos;s DNS points somewhere, as soon
                    as a <Link href="/settings/connections">connection</Link>{" "}
                    serves <span className="mono">dns</span> — no setup, no
                    key.
                  </td>
                </tr>
              ) : (
                report.certificates.map((view) => (
                  <tr
                    key={view.host.id}
                    className={view.status.level === "down" ? "attn" : ""}
                  >
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <span className="mono" style={{ color: "var(--text-heading)" }}>
                          {view.host.hostname}
                        </span>
                        <span className="mono dim">{view.host.zoneName}</span>
                      </div>
                    </td>
                    <td>
                      <StatusDot
                        status={DOT[view.status.level] ?? "idle"}
                        label={view.status.level}
                      />
                      {view.status.summary ? (
                        <div className="dim" style={{ font: "var(--text-small)", marginTop: 2 }}>
                          {view.status.summary}
                        </div>
                      ) : null}
                      <StatusHistory points={view.history} />
                    </td>
                    <td>
                      <ExpiryCell
                        notAfter={view.host.certificate?.notAfter ?? null}
                        daysRemaining={view.daysRemaining}
                      />
                    </td>
                    <td className="dim">{view.host.certificate?.issuer ?? "—"}</td>
                    <td className="dim">
                      {view.host.checkedAt ? timeAgo(view.host.checkedAt) : "—"}
                    </td>
                    <td>
                      <NoteCell
                        projectId={project.id}
                        target={`tls:${view.host.id}`}
                        note={view.note}
                        canWrite={canWrite}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>

        {canWrite ? (
          <Card title="Watch a service.">
            <form method="get" className="row">
              <input type="hidden" name="project" value={project.id} />
              <label className="tpx-field" style={{ minWidth: 340 }}>
                <span className="tpx-field-label">Status page URL or Downdetector slug</span>
                <input
                  className="tpx-input tpx-input--mono"
                  name="find"
                  defaultValue={findTerm}
                  placeholder="https://status.openai.com — or a slug like openai"
                />
              </label>
              <Button type="submit" variant="secondary">
                Find
              </Button>
            </form>
            <p className="dim" style={{ font: "var(--text-small)", marginTop: "var(--space-2)" }}>
              Any Atlassian Statuspage works by URL, and any Downdetector
              company page by slug — including your own product, if it is
              listed there. No credentials involved; keyed status APIs join as
              connections against <span className="mono">service_status</span>.
            </p>

            {findTerm === "" ? null : candidates.length === 0 ? (
              <div className="banner banner--warn" style={{ marginTop: "var(--space-3)", marginBottom: 0 }}>
                Nothing answered for{" "}
                <span className="mono">{findTerm}</span>
                {found.some((source) => source.error) ? (
                  <> — {found.find((source) => source.error)!.error}</>
                ) : (
                  <>
                    . A status page must serve{" "}
                    <span className="mono">/api/v2/summary.json</span>; a slug
                    must have a Downdetector company page.
                  </>
                )}
              </div>
            ) : (
              <div className="repo-rows" style={{ marginTop: "var(--space-3)", border: "1px solid var(--border-1)", borderRadius: "var(--radius-2)" }}>
                {candidates.map(({ source, candidate }) => {
                  const key = `${source.connectorId}:${source.accountId ?? ""}:${candidate.service}`;
                  return (
                    <div key={key} className="repo-row">
                      <span className="repo-name">{candidate.name}</span>
                      <span className="repo-meta">
                        <span className="mono">{candidate.service}</span>
                        <span>{source.sourceLabel}</span>
                        {alreadyWatched.has(key) ? (
                          <Badge tone="ok">watched</Badge>
                        ) : (
                          <form action={watchServiceAction} style={{ display: "inline" }}>
                            <input type="hidden" name="projectId" value={project.id} />
                            <input type="hidden" name="connectorId" value={source.connectorId} />
                            <input type="hidden" name="accountId" value={source.accountId ?? ""} />
                            <input type="hidden" name="service" value={candidate.service} />
                            <Button size="sm" type="submit">
                              Watch
                            </Button>
                          </form>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        ) : null}
      </div>
    </>
  );
}

/** One line per bound capability: the fallback's outcome, made visible. */
function CapabilityStatuses({
  statuses,
}: {
  statuses: DependencyCapabilityStatus[];
}) {
  if (statuses.length === 0) {
    return <span className="dim">no capabilities enabled</span>;
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      {statuses.map((status) => (
        <div
          key={status.capability}
          style={{ display: "flex", alignItems: "center", gap: 8 }}
          title={status.summary ?? undefined}
        >
          <StatusDot status={DOT[status.level] ?? "idle"} />
          <span className="mono">{status.capability}</span>
          <span className="dim" style={{ font: "var(--text-small)" }}>
            {status.level}
            {status.source === "general"
              ? " (service-wide)"
              : status.source === "none"
                ? " (not reported)"
                : status.source === "error"
                  ? " (check failed)"
                  : ""}
          </span>
        </div>
      ))}
    </div>
  );
}

/** The validity window as an operator reads it: the date, then the countdown. */
function ExpiryCell({
  notAfter,
  daysRemaining,
}: {
  notAfter: string | null;
  daysRemaining: number | null;
}) {
  if (!notAfter || daysRemaining === null) {
    return <span className="dim">—</span>;
  }
  const tone =
    daysRemaining < 0 ? "danger" : daysRemaining <= 30 ? "warn" : "neutral";
  const label =
    daysRemaining < 0
      ? `${Math.abs(daysRemaining)}d overdue`
      : `${daysRemaining}d left`;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <span className="mono">{notAfter.slice(0, 10)}</span>
      <Badge tone={tone}>{label}</Badge>
    </div>
  );
}

/** Recent level transitions, tucked behind a disclosure — history, not noise. */
function StatusHistory({ points }: { points: HistoryPoint[] }) {
  if (points.length <= 1) return null;
  return (
    <details style={{ marginTop: 4 }}>
      <summary className="dim" style={{ font: "var(--text-small)", cursor: "pointer" }}>
        history
      </summary>
      <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 4 }}>
        {points.map((point) => (
          <div
            key={`${point.at}-${point.capability ?? "general"}`}
            style={{ display: "flex", alignItems: "center", gap: 8, font: "var(--text-small)" }}
          >
            <StatusDot status={DOT[point.level] ?? "idle"} />
            <span className="dim">{timeAgo(point.at)}</span>
            {point.capability ? <span className="mono">{point.capability}</span> : null}
            <span className="dim">{point.summary ?? point.level}</span>
          </div>
        ))}
      </div>
    </details>
  );
}

/**
 * The operator's own words about a dependency — whose account this is,
 * what breaks when it does, who to page. Free-form on purpose.
 */
function NoteCell({
  projectId,
  target,
  note,
  canWrite,
}: {
  projectId: string;
  target: string;
  note: string | null;
  canWrite: boolean;
}) {
  if (!canWrite) {
    return note ? <span>{note}</span> : <span className="dim">—</span>;
  }
  return (
    <form
      action={monitoringNoteAction}
      style={{ display: "flex", gap: 6, alignItems: "center", minWidth: 0 }}
    >
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="target" value={target} />
      <input
        className="tpx-input"
        name="note"
        defaultValue={note ?? ""}
        placeholder="Add a note…"
        style={{ flex: 1, minWidth: 0, width: "100%" }}
      />
      <Button variant="ghost" size="sm" type="submit">
        Save
      </Button>
    </form>
  );
}
