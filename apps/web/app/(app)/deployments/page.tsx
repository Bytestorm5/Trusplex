import Link from "next/link";
import { Card, Tag } from "@trusplex/ui";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function DeploymentsPage() {
  const { auth } = await requireUser();
  const eng = await engine();
  const project = eng.defaultProject();
  const workloads = await eng.deployments.listWorkloads(auth, project.id);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Deployments.</h1>
          <p>
            Every workload across every connection —{" "}
            <span className="mono">service_deployment</span>. Release moves are
            planned before they are applied; irreversible writes say so first.
          </p>
        </div>
      </div>
      <Card title={`Workloads (${workloads.length}).`} flush>
        <table className="tpx-table">
          <thead>
            <tr>
              <th>Workload</th>
              <th>Kind</th>
              <th>Contract</th>
              <th>Source</th>
              <th>Domains</th>
              <th>Connection</th>
            </tr>
          </thead>
          <tbody>
            {workloads.length === 0 ? (
              <tr>
                <td colSpan={6} className="dim">
                  No workloads. Bind a connection with the{" "}
                  <span className="mono">service_deployment</span> capability
                  under Settings → Connections.
                </td>
              </tr>
            ) : (
              workloads.map((entry) => (
                <tr key={entry.workload.urn}>
                  <td className="mono">
                    <Link
                      href={`/deployments/workload?urn=${encodeURIComponent(entry.workload.urn)}`}
                    >
                      {entry.workload.core.name}
                    </Link>
                  </td>
                  <td>
                    <Tag>{entry.workload.core.kind}</Tag>
                  </td>
                  <td className="mono dim">
                    {entry.workload.core.runtimeContract}
                  </td>
                  <td className="mono dim">{entry.workload.core.source.type}</td>
                  <td className="mono dim" style={{ fontSize: 11.5 }}>
                    {entry.workload.core.domains
                      .map((domain) => domain.hostname)
                      .join(", ") || "—"}
                  </td>
                  <td>{entry.account.label}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
    </>
  );
}
