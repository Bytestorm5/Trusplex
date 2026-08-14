import Link from "next/link";
import { Badge, Button, Card, CapabilityChip, Input } from "@trusplex/ui";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const statusTone = {
  active: "ok",
  degraded: "warn",
  auth_failed: "danger",
  disabled: "neutral",
} as const;

/**
 * Services we intend to connect but have not shipped a connector for.
 * Rendered greyed and unlinked — the live grid is driven by installed
 * connector manifests, never by wishes.
 */
const PLANNED: Array<{ name: string; description: string; capabilities: string[] }> = [
  {
    name: "Porkbun",
    description: "The second registrar+DNS connector — the honest-abstraction test (ADR-0006).",
    capabilities: ["dns", "domain_registration"],
  },
  {
    name: "USPTO TSDR",
    description: "US federal trademark register screening.",
    capabilities: ["trademark_search"],
  },
  {
    name: "EUIPO",
    description: "EU trade mark register screening.",
    capabilities: ["trademark_search"],
  },
];

export default async function ConnectionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    q?: string;
    capability?: string;
    error?: string;
    warning?: string;
    saved?: string;
  }>;
}) {
  const { auth } = await requireUser();
  const params = await searchParams;
  const eng = await engine();
  await eng.auth.require(auth, "trusplex.accounts.read");
  const canManage = await eng.auth.can(auth, "trusplex.accounts.manage");

  const tab = params.tab === "new" ? "new" : "connected";
  const accounts = eng.accounts.list();
  const connectors = eng.registry.all();
  const capabilityFilter = params.capability ?? "";
  const q = (params.q ?? "").toLowerCase();

  // Every capability any installed OR planned service mentions — the filter
  // vocabulary keeps up with the capability catalog, not the other way round.
  const allCapabilities = [
    ...new Set([
      ...connectors.flatMap((c) => c.manifest.capabilities as readonly string[]),
      ...PLANNED.flatMap((p) => p.capabilities),
    ]),
  ].sort();

  const available = connectors
    .filter((c) => !c.manifest.catalog?.builtIn)
    .filter(
      (c) =>
        !capabilityFilter ||
        (c.manifest.capabilities as readonly string[]).includes(capabilityFilter),
    )
    .filter((c) => !q || c.manifest.displayName.toLowerCase().includes(q));

  const planned = PLANNED.filter(
    (p) => !capabilityFilter || p.capabilities.includes(capabilityFilter),
  ).filter((p) => !q || p.name.toLowerCase().includes(q));

  const tabHref = (t: string) => {
    const query = new URLSearchParams({ tab: t });
    return `/settings/connections?${query.toString()}`;
  };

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
      {params.saved ? <div className="banner banner--ok">{params.saved}</div> : null}

      <div className="tpx-tabs" style={{ marginBottom: "var(--space-5)" }}>
        <Link href={tabHref("connected")} className={`tpx-tab ${tab === "connected" ? "tpx-tab--active" : ""}`}>
          Connected <span className="tpx-tab-count">{accounts.length}</span>
        </Link>
        <Link href={tabHref("new")} className={`tpx-tab ${tab === "new" ? "tpx-tab--active" : ""}`}>
          New connection
        </Link>
      </div>

      {tab === "connected" ? (
        <Card flush>
          <table className="tpx-table">
            <thead>
              <tr>
                <th>Connection</th>
                <th>Connector</th>
                <th>Serving</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {accounts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="dim">
                    Nothing connected yet —{" "}
                    <Link href={tabHref("new")}>add a connection</Link>.
                  </td>
                </tr>
              ) : (
                accounts.map((account) => (
                  <tr key={account.id}>
                    <td>
                      <div>{account.label}</div>
                      {account.description ? (
                        <div className="dim" style={{ font: "var(--text-small)" }}>
                          {account.description}
                        </div>
                      ) : null}
                    </td>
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
                    <td style={{ textAlign: "right" }}>
                      {canManage && account.connectorId !== "trusplex-search" ? (
                        <Link
                          href={`/settings/connections/setup?account=${account.id}`}
                        >
                          <Button variant="ghost" size="sm">
                            Manage
                          </Button>
                        </Link>
                      ) : (
                        <span className="dim" style={{ font: "var(--text-small)" }}>
                          built-in
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>
      ) : (
        <div className="stack">
          <Card>
            <form method="get" className="row">
              <input type="hidden" name="tab" value="new" />
              <Input
                label="Search services"
                name="q"
                placeholder="cloudflare"
                defaultValue={params.q ?? ""}
              />
              <div>
                <div
                  style={{
                    font: "var(--text-label)",
                    letterSpacing: "var(--tracking-label)",
                    textTransform: "uppercase",
                    color: "var(--text-muted)",
                    marginBottom: 6,
                  }}
                >
                  Capability
                </div>
                <select name="capability" className="tpx-select-el" defaultValue={capabilityFilter}>
                  <option value="">all capabilities</option>
                  {allCapabilities.map((capability) => (
                    <option key={capability} value={capability}>
                      {capability}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" variant="secondary">
                Filter
              </Button>
            </form>
          </Card>

          <div className="catalog-grid">
            {available.map((connector) => (
              <div key={connector.id} className="catalog-card">
                <div className="catalog-card-head">
                  <span className="catalog-card-name">
                    {connector.manifest.displayName}
                  </span>
                  <Badge tone="ok">available</Badge>
                </div>
                <p>{connector.manifest.catalog?.description ?? ""}</p>
                <div className="catalog-card-caps">
                  {connector.manifest.capabilities.map((capability) => (
                    <CapabilityChip key={capability} id={capability} />
                  ))}
                </div>
                {canManage ? (
                  <Link href={`/settings/connections/setup?connector=${connector.id}`}>
                    <Button style={{ width: "100%" }}>Connect</Button>
                  </Link>
                ) : null}
              </div>
            ))}
            {planned.map((entry) => (
              <div key={entry.name} className="catalog-card catalog-card--planned">
                <div className="catalog-card-head">
                  <span className="catalog-card-name">{entry.name}</span>
                  <Badge tone="neutral">planned</Badge>
                </div>
                <p>{entry.description}</p>
                <div className="catalog-card-caps">
                  {entry.capabilities.map((capability) => (
                    <CapabilityChip key={capability} id={capability} />
                  ))}
                </div>
              </div>
            ))}
            {available.length === 0 && planned.length === 0 ? (
              <p className="dim">
                Nothing matches. The grid is driven by installed connector
                packages — see docs/architecture.md §7 for adding one.
              </p>
            ) : null}
          </div>
        </div>
      )}
    </>
  );
}
