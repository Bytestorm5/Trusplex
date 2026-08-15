import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CapabilityChip,
  Checkbox,
  Dialog,
  Input,
} from "@trusplex/ui";
import { asAccountId, asCapability, asConnectorId } from "@trusplex/kernel";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import {
  addAccountAction,
  removeAccountAction,
  updateAccountAction,
} from "@/lib/actions";

export const dynamic = "force-dynamic";

/**
 * One page for establishing AND editing a connection (they are the same
 * activity at different times). The capability selection drives the smart
 * setup link: where the vendor supports it, "create token" opens their
 * dashboard pre-scoped for exactly what was selected — and re-scoping an
 * existing credential goes through the same link.
 */
export default async function ConnectionSetupPage({
  searchParams,
}: {
  searchParams: Promise<{
    connector?: string;
    account?: string;
    /** Comma list (links, hidden fields). */
    caps?: string;
    /** Repeated checkbox values from the GET refine form. */
    cap?: string | string[];
    /** Present when the refine form round-tripped (so zero ticks = zero caps). */
    capsMarker?: string;
    error?: string;
    confirmDelete?: string;
  }>;
}) {
  const { auth } = await requireUser();
  const params = await searchParams;
  const eng = await engine();
  await eng.auth.require(auth, "trusplex.accounts.manage");

  const editing = params.account
    ? eng.accounts.get(asAccountId(params.account))
    : null;
  const connectorId = editing?.connectorId ?? params.connector;
  if (!connectorId || !eng.registry.has(asConnectorId(connectorId))) notFound();
  const connector = eng.registry.get(asConnectorId(connectorId));
  const manifest = connector.manifest;
  // In-house services are engine infrastructure, not Connections (ADR-0009).
  if (manifest.credentialKinds.includes("none")) notFound();

  // Selected capabilities: the GET refine form wins (repeated ?cap=, with a
  // marker so unticking everything sticks), then an explicit ?caps= list,
  // then the account's current selection, then everything the connector offers.
  const capParam =
    params.cap === undefined
      ? undefined
      : Array.isArray(params.cap)
        ? params.cap
        : [params.cap];
  const selected = new Set(
    params.capsMarker !== undefined
      ? (capParam ?? [])
      : params.caps !== undefined
        ? params.caps.split(",").filter(Boolean)
        : ((editing?.enabledCapabilities as string[] | undefined) ??
            (manifest.capabilities as readonly string[])),
  );
  const selectedCaps = (manifest.capabilities as readonly string[]).filter((c) =>
    selected.has(c),
  );

  const setupLink =
    manifest.credentialSetup?.createCredentialUrl?.(
      selectedCaps.map((c) => asCapability(c)),
      { tokenName: `Trusplex — ${editing?.label ?? "new connection"}` },
    ) ?? null;

  const selfHref = editing
    ? `/settings/connections/setup?account=${editing.id}`
    : `/settings/connections/setup?connector=${connectorId}`;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{editing ? `${editing.label}.` : `Connect ${manifest.displayName}.`}</h1>
          <p>
            {manifest.displayName} ·{" "}
            {editing ? (
              <>
                added {editing.createdAt.slice(0, 10)}
                {editing.fingerprint ? (
                  <>
                    {" "}
                    · fingerprint{" "}
                    <span className="mono">{editing.fingerprint.slice(0, 12)}…</span>
                  </>
                ) : null}
              </>
            ) : (
              (manifest.catalog?.description ?? "")
            )}
          </p>
        </div>
        <Link href={`/settings/connections?tab=${editing ? "connected" : "new"}`}>
          <Button variant="ghost" size="sm">
            ← Connections
          </Button>
        </Link>
      </div>

      {params.error ? <div className="banner banner--error">{params.error}</div> : null}

      <div className="stack">
        <Card title="1 · What should this connection serve?">
          <form method="get" className="row" style={{ alignItems: "center" }}>
            {editing ? (
              <input type="hidden" name="account" value={editing.id} />
            ) : (
              <input type="hidden" name="connector" value={connectorId} />
            )}
            {(manifest.capabilities as readonly string[]).map((capability) => (
              <span
                key={capability}
                style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
              >
                <Checkbox
                  name="cap"
                  value={capability}
                  defaultChecked={selected.has(capability)}
                />
                <CapabilityChip id={capability} />
              </span>
            ))}
            <input type="hidden" name="capsMarker" value="1" />
            <Button type="submit" variant="secondary" size="sm">
              Update selection
            </Button>
            <span className="dim" style={{ font: "var(--text-small)" }}>
              A connection may be able to do more than you want it doing here —
              unticked capabilities are ignored by Trusplex even if the
              credential allows them.
            </span>
          </form>
        </Card>

        <Card title="2 · Credential.">
          <div className="stack">
            {setupLink ? (
              <div className="row" style={{ alignItems: "center" }}>
                <a href={setupLink.url} target="_blank" rel="noreferrer">
                  <Button variant="secondary">
                    <ExternalLink size={14} strokeWidth={1.5} />
                    {setupLink.prefilled
                      ? `Create a pre-scoped token at ${manifest.displayName}`
                      : `Open ${manifest.displayName}'s token page`}
                  </Button>
                </a>
                {setupLink.prefilled ? (
                  <Badge tone="accent">scopes prefilled from your selection</Badge>
                ) : null}
                {setupLink.note ? (
                  <span className="dim" style={{ font: "var(--text-small)" }}>
                    {setupLink.note}
                  </span>
                ) : null}
              </div>
            ) : null}
            {manifest.credentialSetup?.instructions ? (
              <ul
                className="dim"
                style={{ font: "var(--text-small)", margin: 0, paddingLeft: 18 }}
              >
                {manifest.credentialSetup.instructions.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : null}
            {editing ? (
              <p className="dim" style={{ font: "var(--text-small)", margin: 0 }}>
                Changing scopes? Create the re-scoped token with the link above,
                then paste it below. Rotation re-verifies the vendor identity —
                a token pointing at a different account halts writes until you
                confirm the swap.
              </p>
            ) : null}
          </div>
        </Card>

        <Card title={editing ? "3 · Save changes." : "3 · Name it and connect."}>
          <form
            action={editing ? updateAccountAction : addAccountAction}
            className="row"
          >
            {editing ? (
              <input type="hidden" name="accountId" value={editing.id} />
            ) : (
              <input type="hidden" name="connectorId" value={connectorId} />
            )}
            <input type="hidden" name="caps" value={selectedCaps.join(",")} />
            <Input
              label="Name"
              name="label"
              placeholder={`${manifest.displayName} — Acme Corp`}
              defaultValue={editing?.label ?? ""}
              hint="Name the account, not the vendor."
            />
            <Input
              label="Description (optional)"
              name="description"
              placeholder="Client production account — DNS only."
              defaultValue={editing?.description ?? ""}
            />
            {manifest.credentialKinds.includes("api_token") ? (
              <Input
                label={editing ? "New API token (leave empty to keep current)" : "API token"}
                name="token"
                mono
                type="password"
                hint="Verified against the vendor before anything is stored."
              />
            ) : null}
            {connectorId === "cloudflare" ? (
              <Input
                label="Cloudflare account id (optional)"
                name="cloudflareAccountId"
                mono
                defaultValue={String(editing?.config["cloudflareAccountId"] ?? "")}
                hint="Only needed when the token sees several accounts."
              />
            ) : null}
            {editing ? (
              <Checkbox
                name="confirmSwap"
                label="Accept if the new token points at a different vendor account"
              />
            ) : null}
            <Button type="submit">{editing ? "Save changes" : "Verify & connect"}</Button>
          </form>
        </Card>

        {editing ? (
          <Card title="Danger.">
            <div className="row" style={{ alignItems: "center" }}>
              <Link href={`${selfHref}&confirmDelete=1`}>
                <Button variant="danger">Delete connection</Button>
              </Link>
              <span className="dim" style={{ font: "var(--text-small)" }}>
                Removes the connection, its bindings, and its encrypted
                credential. Resources at {manifest.displayName} are untouched.
              </span>
            </div>
          </Card>
        ) : null}
      </div>

      {editing && params.confirmDelete ? (
        <Dialog
          open
          title="Delete connection."
          footer={
            <>
              <Link href={selfHref}>
                <Button variant="secondary">Cancel</Button>
              </Link>
              <form action={removeAccountAction} style={{ display: "inline" }}>
                <input type="hidden" name="accountId" value={editing.id} />
                <Button variant="danger" type="submit">
                  Delete {editing.label}
                </Button>
              </form>
            </>
          }
        >
          <div className="tpx-diff">
            <div className="tpx-diff-line tpx-diff-del">
              - connection {editing.label} ({editing.connectorId})
            </div>
            <div className="tpx-diff-line tpx-diff-del">
              - serving {editing.enabledCapabilities.join(", ")}
            </div>
            <div className="tpx-diff-line tpx-diff-del">
              - encrypted credential {editing.credentialRef}
            </div>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
