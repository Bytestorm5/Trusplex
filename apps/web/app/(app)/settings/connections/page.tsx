import { Badge, Button, Card, CapabilityChip, Input, Select } from "@trusplex/ui";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import { addAccountAction, removeAccountAction } from "@/lib/actions";

export const dynamic = "force-dynamic";

const statusTone = {
  active: "ok",
  degraded: "warn",
  auth_failed: "danger",
  disabled: "neutral",
} as const;

export default async function ConnectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; warning?: string }>;
}) {
  const { auth } = await requireUser();
  const params = await searchParams;
  const eng = await engine();
  await eng.auth.require(auth, "trusplex.accounts.read");
  const canManage = await eng.auth.can(auth, "trusplex.accounts.manage");
  const accounts = eng.accounts.list();
  const connectors = eng.registry.all();

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Connections.</h1>
          <p>
            A connector is code; the credentials it runs against are data. One
            vendor, several accounts, is the normal case — label them well.
          </p>
        </div>
      </div>

      {params.error ? <div className="banner banner--error">{params.error}</div> : null}
      {params.warning ? <div className="banner banner--warn">{params.warning}</div> : null}

      <div className="stack">
        <Card title="Provider accounts." flush>
          <table className="tpx-table">
            <thead>
              <tr>
                <th>Label</th>
                <th>Connector</th>
                <th>Fingerprint</th>
                <th>Capabilities</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {accounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="dim">
                    No connections yet.
                  </td>
                </tr>
              ) : (
                accounts.map((account) => (
                  <tr key={account.id}>
                    <td>{account.label}</td>
                    <td className="mono">{account.connectorId}</td>
                    <td className="mono dim" style={{ fontSize: 11 }}>
                      {account.fingerprint
                        ? `${account.fingerprint.slice(0, 12)}…`
                        : "—"}
                    </td>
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
                    <td style={{ textAlign: "right" }}>
                      {canManage && account.connectorId !== "trusplex-search" ? (
                        <form action={removeAccountAction} style={{ display: "inline" }}>
                          <input type="hidden" name="accountId" value={account.id} />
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

        {canManage ? (
          <Card title="Add a connection.">
            <form action={addAccountAction} className="row">
              <Select
                label="Connector"
                name="connectorId"
                options={connectors
                  .filter((connector) => connector.id !== "trusplex-search")
                  .map((connector) => ({
                    value: connector.id,
                    label: connector.manifest.displayName,
                  }))}
              />
              <Input
                label="Label"
                name="label"
                placeholder="Cloudflare — Acme Corp"
                hint="Name the account, not the vendor."
              />
              <input type="hidden" name="credentialKind" value="api_token" />
              <Input
                label="API token"
                name="token"
                mono
                type="password"
                hint="Scoped token; verified before anything is stored."
              />
              <Input
                label="Cloudflare account id (optional)"
                name="cloudflareAccountId"
                mono
                hint="Only needed when the token sees several accounts."
              />
              <Button type="submit">Verify & add</Button>
            </form>
          </Card>
        ) : null}
      </div>
    </>
  );
}
