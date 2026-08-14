import Link from "next/link";
import { Badge, Card, CapabilityChip, StatusDot } from "@trusplex/ui";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import { timeAgo } from "@/lib/format";

export const dynamic = "force-dynamic";

const statusTone = {
  active: "ok",
  degraded: "warn",
  auth_failed: "danger",
  disabled: "neutral",
} as const;

export default async function OverviewPage() {
  const { held } = await requireUser();
  const eng = await engine();
  // Conditional UI from held keys; the engine remains the real gate.
  const accounts = held.has("trusplex.accounts.read") ? eng.accounts.list() : [];
  const audit = held.has("trusplex.audit.read") ? eng.audit.list({ limit: 8 }) : [];
  const pending = held.has("trusplex.dns.read")
    ? eng.dns.changes({ pendingOnly: true })
    : [];

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Overview.</h1>
          <p>
            {accounts.length} connection{accounts.length === 1 ? "" : "s"} ·{" "}
            {pending.length} change{pending.length === 1 ? "" : "s"} propagating
          </p>
        </div>
      </div>
      <div className="stack">
        <Card title="Connections" flush>
          <table className="tpx-table">
            <thead>
              <tr>
                <th>Label</th>
                <th>Connector</th>
                <th>Capabilities</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {accounts.length === 0 ? (
                <tr>
                  <td colSpan={4} className="dim">
                    No connections yet —{" "}
                    <Link href="/settings/connections">add one</Link>.
                  </td>
                </tr>
              ) : (
                accounts.map((account) => (
                  <tr key={account.id}>
                    <td>{account.label}</td>
                    <td className="mono">{account.connectorId}</td>
                    <td>
                      <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                        {account.enabledCapabilities.map((capability) => (
                          <CapabilityChip key={capability} id={capability} />
                        ))}
                      </span>
                    </td>
                    <td>
                      <Badge tone={statusTone[account.status]}>{account.status}</Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>

        <div className="grid-2">
          <Card title="Changes in flight" flush>
            <table className="tpx-table">
              <tbody>
                {pending.length === 0 ? (
                  <tr>
                    <td className="dim">Nothing propagating.</td>
                  </tr>
                ) : (
                  pending.map((change) => (
                    <tr key={change.id}>
                      <td className="mono">
                        {change.expected.type} {change.expected.name}
                      </td>
                      <td>
                        <StatusDot status="warn" pulse label={`${change.attempts} checks`} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>

          <Card title="Recent activity" flush>
            <table className="tpx-table">
              <tbody>
                {audit.length === 0 ? (
                  <tr>
                    <td className="dim">Nothing yet.</td>
                  </tr>
                ) : (
                  audit.map((event) => (
                    <tr key={event.id}>
                      <td className="mono">{event.action}</td>
                      <td className="dim">{event.actor}</td>
                      <td className="dim">{timeAgo(event.at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        </div>
      </div>
    </>
  );
}
