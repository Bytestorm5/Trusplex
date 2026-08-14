import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Checkbox, Dialog, Input, Select, StatusDot } from "@trusplex/ui";
import { parseUrn } from "@trusplex/kernel";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import { dnsEditAction } from "@/lib/actions";
import { timeAgo } from "@/lib/format";

export const dynamic = "force-dynamic";

const RECORD_TYPES = ["A", "AAAA", "CNAME", "TXT", "MX", "NS", "CAA"];

export default async function DnsRecordsPage({
  searchParams,
}: {
  searchParams: Promise<{
    zone?: string;
    edit?: string;
    confirmDelete?: string;
    error?: string;
  }>;
}) {
  const { auth, held } = await requireUser();
  const params = await searchParams;
  if (!params.zone) notFound();
  const zoneUrn = params.zone as never;

  const eng = await engine();
  const account = eng.accounts.get(parseUrn(zoneUrn).accountId);
  const records = await eng.dns.listRecords(auth, zoneUrn);
  const changes = eng.dns
    .changes({})
    .filter((change) => change.accountId === account.id)
    .slice(-6)
    .reverse();

  const zoneName =
    records[0] !== undefined
      ? records
          .map((r) => r.core.name)
          .reduce((a, b) => (a.length <= b.length ? a : b))
      : "zone";

  const canWrite = held.has("trusplex.dns.write");
  const canDelete = held.has("trusplex.dns.delete");
  const editing = params.edit
    ? records.find((record) => record.urn === params.edit)
    : undefined;
  const deleting = params.confirmDelete
    ? records.find((record) => record.urn === params.confirmDelete)
    : undefined;
  const backHref = `/dns/records?zone=${encodeURIComponent(zoneUrn)}`;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{zoneName}.</h1>
          <p>
            {account.label} · <span className="mono">{account.connectorId}</span>{" "}
            · {records.length} records
          </p>
        </div>
        <Link href="/dns">
          <Button variant="ghost" size="sm">
            ← All zones
          </Button>
        </Link>
      </div>

      {params.error ? <div className="banner banner--error">{params.error}</div> : null}

      <div className="stack">
        <Card title="Records." flush>
          <table className="tpx-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Name</th>
                <th>Content</th>
                <th>TTL</th>
                <th>Ext</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.urn}>
                  <td className="mono">{record.core.type}</td>
                  <td className="mono">{record.core.name}</td>
                  <td className="mono" style={{ maxWidth: 340, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {record.core.content}
                  </td>
                  <td className="mono dim">{record.core.ttl ?? "auto"}</td>
                  <td className="dim" style={{ font: "var(--text-small)" }}>
                    {record.ext["ext.cloudflare.proxied"] === true ? (
                      <Badge tone="accent">proxied</Badge>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    {canWrite ? (
                      <Link href={`${backHref}&edit=${encodeURIComponent(record.urn)}`}>
                        <Button variant="ghost" size="sm">
                          Edit
                        </Button>
                      </Link>
                    ) : null}
                    {canDelete ? (
                      <Link
                        href={`${backHref}&confirmDelete=${encodeURIComponent(record.urn)}`}
                      >
                        <Button variant="ghost" size="sm">
                          Delete
                        </Button>
                      </Link>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {canWrite ? (
          <Card title={editing ? "Edit record." : "New record."}>
            <form action={dnsEditAction} className="row">
              <input type="hidden" name="kind" value={editing ? "update" : "create"} />
              <input type="hidden" name="zoneUrn" value={zoneUrn} />
              {editing ? (
                <input type="hidden" name="recordUrn" value={editing.urn} />
              ) : null}
              <Select
                label="Type"
                name="type"
                options={RECORD_TYPES}
                defaultValue={editing?.core.type ?? "A"}
              />
              <Input
                label="Name (FQDN)"
                name="name"
                mono
                placeholder={`www.${zoneName}`}
                defaultValue={editing?.core.name ?? ""}
              />
              <Input
                label="Content"
                name="content"
                mono
                placeholder="203.0.113.7"
                defaultValue={editing?.core.content ?? ""}
              />
              <Input
                label="TTL (s, empty = auto)"
                name="ttl"
                mono
                defaultValue={editing?.core.ttl?.toString() ?? ""}
              />
              <Input
                label="Priority (MX)"
                name="priority"
                mono
                defaultValue={editing?.core.priority?.toString() ?? ""}
              />
              {account.connectorId === "cloudflare" ? (
                <Checkbox
                  label="Proxied (ext.cloudflare.proxied)"
                  name="proxied"
                  defaultChecked={editing?.ext["ext.cloudflare.proxied"] === true}
                />
              ) : null}
              <Button type="submit">{editing ? "Save" : "Add record"}</Button>
              {editing ? (
                <Link href={backHref}>
                  <Button variant="ghost" type="button">
                    Cancel
                  </Button>
                </Link>
              ) : null}
            </form>
          </Card>
        ) : null}

        <Card title="Recent changes." flush>
          <table className="tpx-table">
            <tbody>
              {changes.length === 0 ? (
                <tr>
                  <td className="dim">No tracked changes for this connection.</td>
                </tr>
              ) : (
                changes.map((change) => (
                  <tr key={change.id}>
                    <td className="mono">
                      {change.action} {change.expected.type} {change.expected.name}
                    </td>
                    <td>
                      <StatusDot
                        status={
                          change.status === "confirmed"
                            ? "ok"
                            : change.status === "timed_out"
                              ? "danger"
                              : "warn"
                        }
                        pulse={change.status === "propagating"}
                        label={change.status}
                      />
                    </td>
                    <td className="dim">{timeAgo(change.createdAt)}</td>
                    <td className="dim" style={{ font: "var(--text-small)" }}>
                      {change.observations[change.observations.length - 1] ?? ""}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>
      </div>

      {deleting ? (
        <Dialog
          open
          title="Delete record."
          footer={
            <>
              <Link href={backHref}>
                <Button variant="secondary">Cancel</Button>
              </Link>
              <form action={dnsEditAction} style={{ display: "inline" }}>
                <input type="hidden" name="kind" value="delete" />
                <input type="hidden" name="zoneUrn" value={zoneUrn} />
                <input type="hidden" name="recordUrn" value={deleting.urn} />
                <Button variant="danger" type="submit">
                  Delete record
                </Button>
              </form>
            </>
          }
        >
          <p style={{ font: "var(--font-body)", color: "var(--text-body)", marginTop: 0 }}>
            This write goes to <strong>{account.label}</strong> and propagation
            will be tracked until resolvers agree it is gone.
          </p>
          <div className="tpx-diff">
            <div className="tpx-diff-line tpx-diff-del">
              - {deleting.core.type} {deleting.core.name} → {deleting.core.content}
            </div>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
