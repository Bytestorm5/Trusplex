import { Card } from "@trusplex/ui";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import { timeAgo } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const { auth } = await requireUser();
  const eng = await engine();
  await eng.auth.require(auth, "trusplex.audit.read");
  const events = eng.audit.list({ limit: 100 });

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Audit.</h1>
          <p>
            Every write names its actor, account, connector, capability, and
            resource — the connector alone is never enough to reconstruct what
            happened.
          </p>
        </div>
      </div>
      <Card flush>
        <table className="tpx-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Actor</th>
              <th>Action</th>
              <th>Account</th>
              <th>Resource</th>
              <th>Diff</th>
            </tr>
          </thead>
          <tbody>
            {events.length === 0 ? (
              <tr>
                <td colSpan={6} className="dim">
                  Nothing yet.
                </td>
              </tr>
            ) : (
              events.map((event) => (
                <tr key={event.id}>
                  <td className="dim" style={{ whiteSpace: "nowrap" }}>
                    {timeAgo(event.at)}
                  </td>
                  <td className="mono">{event.actor}</td>
                  <td className="mono">{event.action}</td>
                  <td className="dim">{event.accountId ?? "—"}</td>
                  <td
                    className="mono dim"
                    style={{ maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 11.5 }}
                  >
                    {event.urn ?? event.note ?? "—"}
                  </td>
                  <td style={{ fontSize: 11.5 }}>
                    {event.diff ? (
                      <div className="tpx-diff" style={{ margin: 0 }}>
                        {event.diff.before ? (
                          <div className="tpx-diff-line tpx-diff-del">
                            - {JSON.stringify(event.diff.before)}
                          </div>
                        ) : null}
                        {event.diff.after ? (
                          <div className="tpx-diff-line tpx-diff-add">
                            + {JSON.stringify(event.diff.after)}
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
    </>
  );
}
