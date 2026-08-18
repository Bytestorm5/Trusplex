import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Dialog, Input, Tag } from "@trusplex/ui";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import { applyReleaseAction, deploymentEnvAction } from "@/lib/actions";
import { timeAgo } from "@/lib/format";

export const dynamic = "force-dynamic";

/** `ext.<connector>.attachments` — the §7 typed reference list, ext-staged. */
const ATTACHMENTS_KEY = /^ext\.[a-z0-9_-]+\.attachments$/;

interface AttachmentRow {
  type: string;
  name: string;
  target: string | null;
}

export default async function WorkloadPage({
  searchParams,
}: {
  searchParams: Promise<{
    urn?: string;
    confirmRelease?: string;
    error?: string;
    notice?: string;
  }>;
}) {
  const { auth, held } = await requireUser();
  const params = await searchParams;
  if (!params.urn) notFound();
  const workloadUrn = params.urn as never;

  const eng = await engine();
  const detail = await eng.deployments.workloadDetail(auth, workloadUrn);
  const { workload, releases, account, profile } = detail;
  const canRelease = held.has("trusplex.deployments.release");
  const canWrite = held.has("trusplex.deployments.write");
  const backHref = `/deployments/workload?urn=${encodeURIComponent(workloadUrn)}`;

  const confirming = params.confirmRelease
    ? releases.find((release) => release.urn === params.confirmRelease)
    : undefined;
  const plan = confirming
    ? await eng.deployments.planRelease(auth, workloadUrn, confirming.urn as never)
    : null;
  const servingNow =
    releases
      .filter((release) => (release.core.trafficPercent ?? 0) > 0)
      .map((release) => `${release.core.label} ${release.core.trafficPercent}%`)
      .join(" + ") || "nothing serving";

  const attachments = Object.entries(workload.ext)
    .filter(([key, value]) => ATTACHMENTS_KEY.test(key) && Array.isArray(value))
    .flatMap(([, value]) => value as AttachmentRow[]);
  const otherExt = Object.entries(workload.ext).filter(
    ([key]) => !ATTACHMENTS_KEY.test(key),
  );

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{workload.core.name}.</h1>
          <p>
            {account.label} · <span className="mono">{account.connectorId}</span>{" "}
            · {workload.core.kind} ·{" "}
            <span className="mono">{workload.core.runtimeContract}</span> ·{" "}
            <span className="mono">{workload.core.source.type}</span>
            {workload.core.domains.length > 0 ? (
              <>
                {" · "}
                <span className="mono">
                  {workload.core.domains.map((d) => d.hostname).join(", ")}
                </span>
              </>
            ) : null}
          </p>
        </div>
        <Link href="/deployments">
          <Button variant="ghost" size="sm">
            ← All workloads
          </Button>
        </Link>
      </div>

      {params.error ? <div className="banner banner--error">{params.error}</div> : null}
      {params.notice ? <div className="banner banner--warn">{params.notice}</div> : null}

      <div className="stack">
        <Card title="Releases." flush>
          <table className="tpx-table">
            <thead>
              <tr>
                <th>Release</th>
                <th>Traffic</th>
                <th>Deployed</th>
                <th>By</th>
                <th>Message</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {releases.map((release) => (
                <tr key={release.urn}>
                  <td className="mono">{release.core.label}</td>
                  <td>
                    {release.core.trafficPercent === null ? (
                      <span className="dim">unknown</span>
                    ) : release.core.trafficPercent > 0 ? (
                      <Badge tone="accent">{release.core.trafficPercent}%</Badge>
                    ) : (
                      <span className="mono dim">0%</span>
                    )}
                  </td>
                  <td className="dim">
                    {release.core.createdAt ? timeAgo(release.core.createdAt) : "—"}
                  </td>
                  <td className="mono dim" style={{ fontSize: 11.5 }}>
                    {release.core.author ?? "—"}
                  </td>
                  <td className="dim" style={{ font: "var(--text-small)" }}>
                    {release.core.message ?? "—"}
                  </td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    {canRelease && release.core.trafficPercent !== 100 ? (
                      <Link
                        href={`${backHref}&confirmRelease=${encodeURIComponent(release.urn)}`}
                      >
                        <Button variant="ghost" size="sm">
                          Point traffic here
                        </Button>
                      </Link>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Environment.">
          <table className="tpx-table">
            <tbody>
              {workload.core.env.length === 0 ? (
                <tr>
                  <td className="dim">No environment variables.</td>
                </tr>
              ) : (
                workload.core.env.map((entry) => (
                  <tr key={entry.key}>
                    <td className="mono">{entry.key}</td>
                    <td
                      className="mono"
                      style={{ maxWidth: 340, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                    >
                      {entry.value.kind === "literal" ? (
                        entry.value.value
                      ) : entry.value.kind === "write_only" ? (
                        <Badge tone="neutral">write-only</Badge>
                      ) : (
                        <>
                          <Badge tone="info">provider ref</Badge>{" "}
                          <span className="dim" style={{ fontSize: 11.5 }}>
                            {JSON.stringify(entry.value.raw)}
                          </span>
                        </>
                      )}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      {canWrite && entry.value.kind === "literal" ? (
                        <form action={deploymentEnvAction} style={{ display: "inline" }}>
                          <input type="hidden" name="workloadUrn" value={workloadUrn} />
                          <input type="hidden" name="op" value="remove" />
                          <input type="hidden" name="key" value={entry.key} />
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
          {canWrite ? (
            <form action={deploymentEnvAction} className="row" style={{ marginTop: "var(--space-4)" }}>
              <input type="hidden" name="workloadUrn" value={workloadUrn} />
              <input type="hidden" name="op" value="set" />
              <Input label="Key" name="key" mono placeholder="API_URL" />
              <Input label="Value (plaintext)" name="value" mono placeholder="https://…" />
              <Button type="submit">Set variable</Button>
            </form>
          ) : null}
          <p className="dim" style={{ font: "var(--text-small)", marginBottom: 0 }}>
            A write never replaces a value that cannot be read back — secrets
            and provider references are preserved verbatim and edited in the
            provider dashboard.
          </p>
        </Card>

        {attachments.length > 0 ? (
          <Card title="Attachments." flush>
            <table className="tpx-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Binding</th>
                  <th>Target</th>
                </tr>
              </thead>
              <tbody>
                {attachments.map((attachment) => (
                  <tr key={`${attachment.type}:${attachment.name}`}>
                    <td className="mono dim">{attachment.type}</td>
                    <td className="mono">{attachment.name}</td>
                    <td className="mono dim">{attachment.target ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        ) : null}

        <Card title="Provider profile.">
          <div className="row" style={{ flexWrap: "wrap", gap: "var(--space-2)" }}>
            {profile.releaseModel ? <Tag>release: {profile.releaseModel}</Tag> : null}
            {profile.deployGranularity ? (
              <Tag>granularity: {profile.deployGranularity}</Tag>
            ) : null}
            {profile.scale.toZero ? (
              <Tag>
                to zero: {profile.scale.toZero}
                {profile.scale.operatorControlled === false ? " (not a knob)" : ""}
              </Tag>
            ) : null}
            {profile.scale.dimension ? <Tag>scales on: {profile.scale.dimension}</Tag> : null}
            {profile.regions.model ? <Tag>regions: {profile.regions.model}</Tag> : null}
            {profile.sourceInputs.map((input) => (
              <Tag key={input}>accepts: {input}</Tag>
            ))}
            {profile.envValueKinds.map((kind) => (
              <Tag key={kind}>env: {kind}</Tag>
            ))}
          </div>
          {otherExt.length > 0 ? (
            <p className="mono dim" style={{ fontSize: 11.5, margin: "var(--space-3) 0 0" }}>
              {otherExt
                .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
                .join(" · ")}
            </p>
          ) : null}
          {(detail.declaration.notes ?? []).length > 0 ? (
            <ul className="dim" style={{ font: "var(--text-small)", margin: "var(--space-3) 0 0", paddingLeft: "1.2em" }}>
              {(detail.declaration.notes ?? []).map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          ) : null}
        </Card>
      </div>

      {confirming && plan ? (
        <Dialog
          open
          title={
            plan.blockers.length > 0
              ? `Cannot point traffic at ${plan.targetLabel}.`
              : `Point traffic at ${plan.targetLabel}.`
          }
          footer={
            <>
              <Link href={backHref}>
                <Button variant="secondary">Cancel</Button>
              </Link>
              {plan.blockers.length === 0 ? (
                <form action={applyReleaseAction} style={{ display: "inline" }}>
                  <input type="hidden" name="workloadUrn" value={workloadUrn} />
                  <input type="hidden" name="releaseUrn" value={confirming.urn} />
                  <Button
                    variant={plan.irreversible ? "danger" : "primary"}
                    type="submit"
                  >
                    {plan.kind === "rollback" ? "Roll back" : "Promote"} to{" "}
                    {plan.targetLabel}
                  </Button>
                </form>
              ) : null}
            </>
          }
        >
          <div className="tpx-diff">
            <div className="tpx-diff-line tpx-diff-del">- traffic: {servingNow}</div>
            <div className="tpx-diff-line tpx-diff-add">
              + traffic: {plan.targetLabel} 100%
            </div>
          </div>
          {plan.blockers.length > 0 ? (
            <div className="banner banner--error" style={{ marginTop: "var(--space-3)" }}>
              {plan.blockers.map((blocker) => (
                <div key={blocker}>{blocker}</div>
              ))}
            </div>
          ) : null}
          {plan.irreversible ? (
            <div className="banner banner--warn" style={{ marginTop: "var(--space-3)" }}>
              <strong>Irreversible.</strong>{" "}
              {plan.irreversibleReasons.join(" ")}
            </div>
          ) : null}
          {plan.sideEffects.length > 0 || plan.summary.length > 1 ? (
            <ul className="dim" style={{ font: "var(--text-small)", margin: "var(--space-3) 0 0", paddingLeft: "1.2em" }}>
              {plan.summary.slice(1).map((line) => (
                <li key={line}>{line}</li>
              ))}
              {plan.sideEffects.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : null}
        </Dialog>
      ) : null}
    </>
  );
}
