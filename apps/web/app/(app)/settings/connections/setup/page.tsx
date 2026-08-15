import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Button,
  Card,
  Checkbox,
  Dialog,
  Input,
  ServiceMark,
} from "@trusplex/ui";
import {
  asAccountId,
  asCapability,
  asConnectorId,
  type ConnectorConfigField,
} from "@trusplex/kernel";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import { markGlyph } from "@/lib/marks";
import {
  addAccountAction,
  removeAccountAction,
  updateAccountAction,
} from "@/lib/actions";
import { CapabilityPicker } from "./capability-picker";
import { linkKeyOf, type SetupLink } from "./link-key";

export const dynamic = "force-dynamic";

/**
 * One page for establishing AND editing a connection (they are the same
 * activity at different times), laid out as two columns: the fields on the
 * left, the decisions on the right. A connector's fields are a column
 * because a form read top to bottom is read; the same fields in a row are
 * scanned and mis-filled.
 */
export default async function ConnectionSetupPage({
  searchParams,
}: {
  searchParams: Promise<{
    connector?: string;
    account?: string;
    /** Comma list, set by the catalog's per-capability sections. */
    caps?: string;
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
  const kinds = manifest.credentialKinds;
  if (kinds.length === 1 && kinds[0] === "none") notFound();

  const capabilities = manifest.capabilities as readonly string[];
  // Arriving from the catalog's `dns` section preselects dns and nothing
  // else: the section is what was being shopped for. The picker shows the
  // selection, so nothing is decided behind the operator's back.
  const requested = (params.caps ?? "")
    .split(",")
    .filter((capability) => capabilities.includes(capability));
  const selected =
    requested.length > 0
      ? requested
      : ((editing?.enabledCapabilities as string[] | undefined) ?? capabilities);

  // Every possible deep link, computed once. Connectors implement a handful
  // of capabilities, so the subset space is tiny — and precomputing it is
  // what lets the picker stay client-side without losing typed input.
  const links = setupLinksFor(capabilities, (subset) =>
    manifest.credentialSetup?.createCredentialUrl?.(
      subset.map((capability) => asCapability(capability)),
      { tokenName: `Trusplex — ${editing?.label ?? "new connection"}` },
    ) ?? null,
  );

  const selfHref = editing
    ? `/settings/connections/setup?account=${editing.id}`
    : `/settings/connections/setup?connector=${connectorId}`;
  const configFields = manifest.configFields ?? [];
  const takesToken = kinds.includes("api_token");
  const takesPair = kinds.includes("key_pair");
  const credentialOptional = kinds.includes("none") && kinds.length > 1;
  const labels = manifest.credentialLabels ?? {};
  // The key id half of a key_pair is not a secret — showing which client
  // this connection is beats making the operator guess before rotating.
  const currentCredential = editing ? eng.accounts.credentialsOf(editing) : null;
  const currentKeyId =
    currentCredential?.kind === "key_pair" ? currentCredential.keyId : null;

  return (
    <>
      <div className="page-header">
        <div className="setup-identity">
          <ServiceMark
            name={manifest.displayName}
            src={manifest.catalog?.iconUrl ?? null}
            glyph={markGlyph(manifest.catalog?.icon)}
            size={34}
          />
          <div>
            <h1>{editing ? `${editing.label}.` : `Connect ${manifest.displayName}.`}</h1>
            <p>
              {manifest.displayName}
              {editing ? (
                <>
                  {" "}
                  · <span className="mono">{editing.slug}</span> · added{" "}
                  {editing.createdAt.slice(0, 10)}
                  {editing.fingerprint ? (
                    <>
                      {" "}
                      · fingerprint{" "}
                      <span className="mono">
                        {editing.fingerprint.slice(0, 24)}
                        {editing.fingerprint.length > 24 ? "…" : ""}
                      </span>
                    </>
                  ) : null}
                </>
              ) : null}
            </p>
          </div>
        </div>
        <Link href={`/settings/connections?tab=${editing ? "connected" : "new"}`}>
          <Button variant="ghost" size="sm">
            ← Connections
          </Button>
        </Link>
      </div>

      {params.error ? <div className="banner banner--error">{params.error}</div> : null}

      <form action={editing ? updateAccountAction : addAccountAction}>
        {editing ? (
          <input type="hidden" name="accountId" value={editing.id} />
        ) : (
          <input type="hidden" name="connectorId" value={connectorId} />
        )}
        <div className="setup-grid">
          <div className="setup-column">
            <Card title="Connection.">
              <div className="field-column">
                <Input
                  label="Name"
                  name="label"
                  placeholder={`${manifest.displayName} — Acme Corp`}
                  defaultValue={editing?.label ?? ""}
                  hint="Name the account, not the vendor."
                />
                <Input
                  label="Key"
                  name="slug"
                  mono
                  defaultValue={
                    editing?.slug ?? eng.accounts.nextSlug(asConnectorId(connectorId))
                  }
                  hint="Short and stable. Projects imported here are keyed by it — GitHub1/Bytestorm5/Trusplex."
                />
                <Input
                  label="Description (optional)"
                  name="description"
                  placeholder="What this connection is for."
                  defaultValue={editing?.description ?? ""}
                />
              </div>
            </Card>

            {configFields.length > 0 ? (
              <Card title="Settings.">
                <div className="field-column">
                  {configFields.map((field) => (
                    <ConfigInput
                      key={field.key}
                      field={field}
                      value={editing?.config[field.key]}
                    />
                  ))}
                </div>
              </Card>
            ) : null}

            <Card title="Credential.">
              <div className="field-column">
                {takesToken ? (
                  <Input
                    label={
                      editing
                        ? `New ${(labels.apiToken ?? "API token").toLowerCase()} (leave empty to keep current)`
                        : (labels.apiToken ?? "API token")
                    }
                    name="token"
                    mono
                    type="password"
                    hint={
                      credentialOptional
                        ? "Optional — a public remote needs none."
                        : "Verified against the vendor before anything is stored."
                    }
                  />
                ) : null}
                {takesPair ? (
                  <>
                    <Input
                      label={labels.keyId ?? "Key id"}
                      name="keyId"
                      mono
                      {...(currentKeyId
                        ? {
                            hint: `Currently ${currentKeyId}. Fill both fields to replace the credential, or leave both empty to keep it.`,
                          }
                        : {})}
                    />
                    <Input
                      label={labels.secret ?? "Secret"}
                      name="secret"
                      mono
                      type="password"
                      hint="Leave empty when the vendor issues none — a public OAuth client, for instance."
                    />
                  </>
                ) : null}
                {editing ? (
                  <Checkbox
                    name="confirmSwap"
                    label="Accept if the new credential points at a different vendor account"
                  />
                ) : null}
              </div>
            </Card>

            <div className="setup-actions">
              <Button type="submit">
                {editing ? "Save changes" : "Verify & connect"}
              </Button>
              <span className="dim" style={{ font: "var(--text-small)" }}>
                Credentials are verified against the vendor before anything is
                stored, and encrypted with a data key of this connection's own.
              </span>
            </div>
          </div>

          <div className="setup-column">
            <Card title="Serving.">
              <div className="stack" style={{ gap: "var(--space-3)" }}>
                <CapabilityPicker
                  capabilities={capabilities}
                  initial={selected}
                  links={links}
                  connectorName={manifest.displayName}
                  {...(manifest.credentialSetup?.instructions
                    ? { instructions: manifest.credentialSetup.instructions }
                    : {})}
                  {...(editing
                    ? {
                        rotationNote:
                          "Changing scopes? Create the re-scoped credential with the link above, then paste it in. Rotation re-verifies the vendor identity — a credential pointing at a different account halts writes until you confirm the swap.",
                      }
                    : {})}
                />
              </div>
            </Card>

            {manifest.catalog?.description ? (
              <Card title="About.">
                <p style={{ font: "var(--text-small)", color: "var(--text-body)" }}>
                  {manifest.catalog.description}
                </p>
                {manifest.catalog.docsUrl ? (
                  <p style={{ marginTop: "var(--space-3)" }}>
                    <a
                      href={manifest.catalog.docsUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{ font: "var(--text-small)" }}
                    >
                      Vendor documentation
                    </a>
                  </p>
                ) : null}
              </Card>
            ) : null}

            {editing ? (
              <Card title="Redirect URI." >
                <p className="dim" style={{ font: "var(--text-small)", margin: 0 }}>
                  For identity providers, configure this callback at the vendor:
                </p>
                <p className="mono" style={{ marginTop: 6, wordBreak: "break-all" }}>
                  {"<origin>"}/api/auth/oidc/{editing.id}/callback
                </p>
              </Card>
            ) : null}
          </div>
        </div>
      </form>

      {editing ? (
        <Card title="Danger." style={{ marginTop: "var(--space-4)" }}>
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
              - connection {editing.label} ({editing.slug} · {editing.connectorId})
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

/** A manifest-declared config field, rendered without the app knowing the vendor. */
function ConfigInput({
  field,
  value,
}: {
  field: ConnectorConfigField;
  value: unknown;
}) {
  const current =
    typeof value === "string"
      ? value
      : Array.isArray(value)
        ? value.join("\n")
        : "";
  if (field.kind === "multiline_list") {
    return (
      <label className="tpx-field">
        <span className="tpx-field-label">{field.label}</span>
        <textarea
          name={`config.${field.key}`}
          className="tpx-input tpx-input--mono"
          rows={5}
          style={{ height: "auto", padding: "8px 10px", resize: "vertical" }}
          placeholder={field.placeholder ?? ""}
          defaultValue={current || (field.defaultValue ?? "")}
        />
        {field.hint ? <span className="tpx-field-hint">{field.hint}</span> : null}
      </label>
    );
  }
  return (
    <Input
      label={field.label}
      name={`config.${field.key}`}
      mono={field.kind === "mono" || field.kind === "url"}
      placeholder={field.placeholder ?? ""}
      defaultValue={current || (field.defaultValue ?? "")}
      {...(field.hint ? { hint: field.hint } : {})}
    />
  );
}

/**
 * Every non-empty subset of the connector's capabilities → its setup link.
 * Guarded: a connector with many capabilities falls back to the full-set
 * link rather than computing 2^n of them.
 */
function setupLinksFor(
  capabilities: readonly string[],
  build: (subset: readonly string[]) => SetupLink | null,
): Record<string, SetupLink | null> {
  const links: Record<string, SetupLink | null> = {};
  if (capabilities.length > 6) {
    links[linkKeyOf(capabilities)] = build(capabilities);
    return links;
  }
  const total = 1 << capabilities.length;
  for (let mask = 0; mask < total; mask += 1) {
    const subset = capabilities.filter((_, index) => (mask & (1 << index)) !== 0);
    links[linkKeyOf(subset)] = build(subset);
  }
  return links;
}
