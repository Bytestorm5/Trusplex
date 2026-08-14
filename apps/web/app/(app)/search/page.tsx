import Link from "next/link";
import { Badge, Button, Card, Input, Tag } from "@trusplex/ui";
import type { SearchReport } from "@trusplex/engine";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import { registerDomainAction } from "@/lib/actions";
import { errorMessage } from "@/lib/format";

export const dynamic = "force-dynamic";

const verdictTone = { available: "ok", registered: "danger", unknown: "warn" } as const;

/** Keyless deep links for manual review — no API key, so not a Connection. */
const MANUAL_TRADEMARK_LINKS = (term: string) => [
  {
    registry: "USPTO (US)",
    url: `https://tmsearch.uspto.gov/search/search-information?query=${encodeURIComponent(term)}`,
  },
  {
    registry: "EUIPO (EU)",
    url: `https://euipo.europa.eu/eSearch/#basic/1+1+1+1/100+100+100+100/${encodeURIComponent(term)}`,
  },
  {
    registry: "WIPO Global Brand DB",
    url: `https://branddb.wipo.int/en/similarname?q=${encodeURIComponent(term)}`,
  },
];

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{
    base?: string;
    tlds?: string;
    variants?: string;
    error?: string;
    registered?: string;
  }>;
}) {
  const { auth } = await requireUser();
  const params = await searchParams;
  const eng = await engine();
  const project = eng.defaultProject();

  let report: SearchReport | null = null;
  let searchError: string | null = null;
  if (params.base) {
    try {
      report = await eng.search.search(auth, project.id, {
        base: params.base.toLowerCase().trim(),
        tlds: (params.tlds ?? "")
          .split(",")
          .map((tld) => tld.trim().toLowerCase())
          .filter(Boolean),
        variants: params.variants !== "off",
        limit: 24,
      });
    } catch (error) {
      searchError = errorMessage(error);
    }
  }

  const query = new URLSearchParams({
    base: params.base ?? "",
    tlds: params.tlds ?? "",
    variants: params.variants ?? "on",
  }).toString();

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Domain search.</h1>
          <p>
            RDAP against the registries, presence via DNS, trademark screening,
            and availability from every connection that can answer.
          </p>
        </div>
      </div>

      {params.error ? <div className="banner banner--error">{params.error}</div> : null}
      {params.registered ? (
        <div className="banner banner--ok">
          Registered <span className="mono">{params.registered}</span>. It will
          appear under DNS once the zone exists.
        </div>
      ) : null}
      {searchError ? <div className="banner banner--error">{searchError}</div> : null}

      <div className="stack">
        <Card title="Search.">
          <form method="get" className="row">
            <Input
              label="Working name"
              name="base"
              mono
              placeholder="trusplex"
              defaultValue={params.base ?? ""}
            />
            <Input
              label="TLDs (comma-separated, optional)"
              name="tlds"
              mono
              placeholder="com, dev, io"
              defaultValue={params.tlds ?? ""}
            />
            <Button type="submit">Search</Button>
          </form>
        </Card>

        {report ? (
          <>
            {report.trademark && report.trademarkSource ? (
              <Card title="Trademark screen.">
                <div className="row" style={{ alignItems: "center" }}>
                  <Badge
                    tone={
                      report.trademark.core.status === "hits"
                        ? "danger"
                        : report.trademark.core.status === "clear"
                          ? "ok"
                          : "warn"
                    }
                  >
                    {report.trademark.core.status}
                  </Badge>
                  <span className="dim" style={{ font: "var(--text-small)" }}>
                    via {report.trademarkSource.label}
                    {report.trademark.core.note ? ` — ${report.trademark.core.note}` : ""}
                  </span>
                  <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                    {report.trademark.core.registries.map((registry) => (
                      <a
                        key={registry.registry}
                        href={registry.url ?? "#"}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Tag mono>{registry.registry} ↗</Tag>
                      </a>
                    ))}
                  </span>
                </div>
              </Card>
            ) : (
              <Card title="Trademark screen.">
                <div className="row" style={{ alignItems: "center" }}>
                  <Badge tone="neutral">no connection</Badge>
                  <span className="dim" style={{ font: "var(--text-small)" }}>
                    Registry screening needs a trademark_search connection —
                    registers sit behind API keys, and anything needing a key
                    is a Connection.{" "}
                    <Link href="/settings/connections?tab=new&capability=trademark_search">
                      Browse the catalog
                    </Link>
                    . Until then, review manually:
                  </span>
                  <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                    {MANUAL_TRADEMARK_LINKS(report.query.base).map((registry) => (
                      <a
                        key={registry.registry}
                        href={registry.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Tag mono>{registry.registry} ↗</Tag>
                      </a>
                    ))}
                  </span>
                </div>
              </Card>
            )}

            <Card title={`Candidates (${report.candidates.length}).`} flush>
              <table className="tpx-table">
                <thead>
                  <tr>
                    <th>Domain</th>
                    <th>Verdict</th>
                    <th>Registry (RDAP)</th>
                    <th>Presence</th>
                    <th>Register</th>
                  </tr>
                </thead>
                <tbody>
                  {report.candidates.map((candidate) => (
                    <tr key={candidate.candidate.domain}>
                      <td className="mono">{candidate.candidate.domain}</td>
                      <td>
                        <Badge tone={verdictTone[candidate.verdict]}>
                          {candidate.verdict}
                        </Badge>
                      </td>
                      <td className="dim" style={{ font: "var(--text-small)" }}>
                        {candidate.rdap
                          ? `${candidate.rdap.core.verdict} (${candidate.rdap.core.confidence})${
                              candidate.rdap.core.expiresAt
                                ? ` · expires ${candidate.rdap.core.expiresAt.slice(0, 10)}`
                                : ""
                            }`
                          : "—"}
                      </td>
                      <td className="dim" style={{ font: "var(--text-small)" }}>
                        {candidate.presence?.core.observations.join("; ") ?? "—"}
                      </td>
                      <td>
                        {candidate.verdict === "available" &&
                        report.registrarsWithRegistration.length > 0 ? (
                          <form action={registerDomainAction} className="row">
                            <input type="hidden" name="domain" value={candidate.candidate.domain} />
                            <input type="hidden" name="query" value={query} />
                            <select
                              name="accountId"
                              className="tpx-select-el"
                              style={{ height: 28 }}
                              defaultValue={report.registrarsWithRegistration[0]!.accountId}
                            >
                              {report.registrarsWithRegistration.map((registrar) => (
                                <option key={registrar.accountId} value={registrar.accountId}>
                                  {registrar.label}
                                </option>
                              ))}
                            </select>
                            <Button size="sm" variant="secondary" type="submit">
                              Register
                            </Button>
                          </form>
                        ) : candidate.verdict === "available" ? (
                          <span className="dim" style={{ font: "var(--text-small)" }}>
                            no connection can register
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </>
        ) : null}
      </div>
    </>
  );
}
