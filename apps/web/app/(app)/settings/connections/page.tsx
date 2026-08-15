import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  CapabilityChip,
  Input,
  MultiSelect,
  ServiceMark,
  StructuralRule,
} from "@trusplex/ui";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import { markGlyph } from "@/lib/marks";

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
const PLANNED: Array<{ name: string; capabilities: string[] }> = [
  { name: "Porkbun", capabilities: ["dns", "domain_registration"] },
  { name: "GitLab", capabilities: ["git_transport"] },
  { name: "USPTO TSDR", capabilities: ["trademark_search"] },
  { name: "EUIPO", capabilities: ["trademark_search"] },
];

/** The section's capability first, then the rest in their manifest order. */
const orderedFor = (
  capability: string,
  capabilities: readonly string[],
): string[] => [
  capability,
  ...capabilities.filter((entry) => entry !== capability),
];

export default async function ConnectionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    q?: string;
    capability?: string | string[];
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
  const q = (params.q ?? "").toLowerCase();
  const capabilityFilter =
    params.capability === undefined
      ? []
      : Array.isArray(params.capability)
        ? params.capability
        : [params.capability];

  // The reverse of the key rule (ADR-0009): connectors that need no key are
  // in-house engine infrastructure, not Connections — never in the catalog.
  const connectable = connectors.filter((connector) => {
    const kinds = connector.manifest.credentialKinds;
    return !(kinds.length === 1 && kinds[0] === "none");
  });

  // Every capability any connectable OR planned service mentions — the
  // filter vocabulary keeps up with the catalog, not the other way round.
  const capabilityCounts = new Map<string, number>();
  for (const capability of [
    ...connectable.flatMap((c) => c.manifest.capabilities as readonly string[]),
    ...PLANNED.flatMap((p) => p.capabilities),
  ]) {
    capabilityCounts.set(capability, (capabilityCounts.get(capability) ?? 0) + 1);
  }
  const capabilityOptions = [...capabilityCounts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([value, count]) => ({ value, label: value, count }));

  const nameMatches = (name: string): boolean =>
    q === "" || name.toLowerCase().includes(q);
  const capabilityShown = (capability: string): boolean =>
    capabilityFilter.length === 0 || capabilityFilter.includes(capability);

  /**
   * The catalog is grouped BY CAPABILITY, not by service, so a service
   * appears once per capability it implements. The duplication is the
   * point: someone opening this page is shopping for a capability — "who
   * can do dns" — and a flat grid makes them read every card to find out.
   */
  const sections = [...capabilityCounts.keys()]
    .filter(capabilityShown)
    .sort((a, b) => a.localeCompare(b))
    .map((capability) => ({
      capability,
      available: connectable.filter(
        (connector) =>
          (connector.manifest.capabilities as readonly string[]).includes(
            capability,
          ) && nameMatches(connector.manifest.displayName),
      ),
      planned: PLANNED.filter(
        (entry) =>
          entry.capabilities.includes(capability) && nameMatches(entry.name),
      ),
    }))
    .filter(
      (section) => section.available.length > 0 || section.planned.length > 0,
    );

  const tabHref = (t: string) => `/settings/connections?tab=${t}`;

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
                <th>Key</th>
                <th>Connector</th>
                <th>Serving</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {accounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="dim">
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
                    <td>
                      <span className="project-key">{account.slug}</span>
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
                      {canManage ? (
                        <Link
                          href={`/settings/connections/setup?account=${account.id}`}
                        >
                          <Button variant="ghost" size="sm">
                            Manage
                          </Button>
                        </Link>
                      ) : null}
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
            <form method="get" className="filter-bar">
              <input type="hidden" name="tab" value="new" />
              <Input
                label="Search services"
                name="q"
                placeholder="github"
                defaultValue={params.q ?? ""}
              />
              <MultiSelect
                label="Capability"
                name="capability"
                options={capabilityOptions}
                selected={capabilityFilter}
                placeholder="all capabilities"
                submitOnChange
              />
              <Button type="submit" variant="secondary">
                Filter
              </Button>
            </form>
          </Card>

          {sections.map((section) => (
            <section key={section.capability} className="catalog-section">
              <header className="catalog-section-head">
                <span className="catalog-section-name">{section.capability}</span>
                <span className="catalog-section-count">
                  {section.available.length} available
                  {section.planned.length > 0
                    ? ` · ${section.planned.length} planned`
                    : ""}
                </span>
                <StructuralRule className="catalog-section-rule" />
              </header>
              <div className="catalog-grid">
                {section.available.map((connector) => (
                  <div
                    key={`${section.capability}:${connector.id}`}
                    className="catalog-card"
                  >
                    <div className="catalog-card-head">
                      <ServiceMark
                        name={connector.manifest.displayName}
                        src={connector.manifest.catalog?.iconUrl ?? null}
                        glyph={markGlyph(connector.manifest.catalog?.icon)}
                      />
                      <span className="catalog-card-name">
                        {connector.manifest.displayName}
                      </span>
                    </div>
                    <div className="catalog-card-caps">
                      {/* The section's own capability leads; the rest say
                          what else this one connection would also serve. */}
                      {orderedFor(
                        section.capability,
                        connector.manifest.capabilities as readonly string[],
                      ).map((capability) => (
                        <CapabilityChip
                          key={capability}
                          id={capability}
                          className={
                            capability === section.capability
                              ? "cap--section"
                              : "cap--other"
                          }
                        />
                      ))}
                    </div>
                    {canManage ? (
                      <Link
                        href={`/settings/connections/setup?connector=${connector.id}&caps=${section.capability}`}
                      >
                        <Button style={{ width: "100%" }}>Connect</Button>
                      </Link>
                    ) : null}
                  </div>
                ))}
                {section.planned.map((entry) => (
                  <div
                    key={`${section.capability}:${entry.name}`}
                    className="catalog-card catalog-card--planned"
                  >
                    <div className="catalog-card-head">
                      <ServiceMark name={entry.name} />
                      <span className="catalog-card-name">{entry.name}</span>
                    </div>
                    <div className="catalog-card-caps">
                      {orderedFor(section.capability, entry.capabilities).map(
                        (capability) => (
                          <CapabilityChip
                            key={capability}
                            id={capability}
                            className={
                              capability === section.capability
                                ? "cap--section"
                                : "cap--other"
                            }
                          />
                        ),
                      )}
                    </div>
                    <div className="catalog-card-status">
                      <Badge tone="neutral">planned</Badge>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
          {sections.length === 0 ? (
            <p className="dim">
              Nothing matches. The catalog is driven by installed connector
              packages — see docs/architecture.md §7 for adding one.
            </p>
          ) : null}
        </div>
      )}
    </>
  );
}
