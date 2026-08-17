import Link from "next/link";
import { Badge, Button, Card } from "@trusplex/ui";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function DnsZonesPage() {
  const { auth } = await requireUser();
  const eng = await engine();
  const project = eng.defaultProject();
  const zones = await eng.dns.listZones(auth, project.id);
  const wizards = await eng.wizards.list(auth, project.id);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>DNS.</h1>
          <p>
            Every zone across every connection. Two connections can hold the
            same apex — the account label says which is which.
          </p>
        </div>
        {wizards.some((wizard) => wizard.available) ? (
          <Link href="/dns/email">
            <Button variant="secondary" size="sm">
              Email setup
            </Button>
          </Link>
        ) : null}
      </div>
      <Card title={`Zones (${zones.length}).`} flush>
        <table className="tpx-table">
          <thead>
            <tr>
              <th>Zone</th>
              <th>Connection</th>
              <th>Status</th>
              <th>Nameservers</th>
            </tr>
          </thead>
          <tbody>
            {zones.length === 0 ? (
              <tr>
                <td colSpan={4} className="dim">
                  No zones. Add a connection with the dns capability under
                  Settings → Connections.
                </td>
              </tr>
            ) : (
              zones.map((entry) => (
                <tr key={entry.zone.urn}>
                  <td className="mono">
                    <Link
                      href={`/dns/records?zone=${encodeURIComponent(entry.zone.urn)}`}
                    >
                      {entry.zone.core.name}
                    </Link>
                  </td>
                  <td>{entry.account.label}</td>
                  <td>
                    <Badge tone={entry.zone.core.status === "active" ? "ok" : "warn"}>
                      {entry.zone.core.status}
                    </Badge>
                  </td>
                  <td className="mono dim" style={{ fontSize: 11.5 }}>
                    {entry.zone.core.nameservers.join(", ") || "—"}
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
