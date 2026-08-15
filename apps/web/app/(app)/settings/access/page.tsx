import Link from "next/link";
import { Badge, Button, Card, Input, Select, ServiceMark } from "@trusplex/ui";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import { addUserAction, setUserActiveAction } from "@/lib/actions";

export const dynamic = "force-dynamic";

export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { auth } = await requireUser();
  const params = await searchParams;
  const eng = await engine();
  await eng.auth.require(auth, "trusplex.users.manage");
  const users = eng.auth.users.list();
  // Identity providers are Connections now (ADR-0010) — this page links to
  // them rather than owning a second, half-featured place to configure a
  // credential.
  const providers = eng.auth.federated.providers();
  const roles = eng.auth.roles();
  const grants = new Map<string, string[]>();
  for (const user of users) {
    const rows = await eng.auth.grantsOf(user.id);
    grants.set(
      user.id,
      rows.map((row) => row.roleId ?? row.pattern ?? "?"),
    );
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Access.</h1>
          <p>
            Identity lives here; permissions live in Alfiz. Users hold roles;
            roles are named bundles of permission patterns.
          </p>
        </div>
      </div>

      {params.error ? <div className="banner banner--error">{params.error}</div> : null}

      <div className="stack">
        <Card title="Users." flush>
          <table className="tpx-table">
            <thead>
              <tr>
                <th>Username</th>
                <th>Source</th>
                <th>Roles / grants</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td className="mono">{user.username}</td>
                  <td className="dim">{user.source}</td>
                  <td className="mono dim" style={{ fontSize: 11.5 }}>
                    {(grants.get(user.id) ?? []).join(", ") || "—"}
                  </td>
                  <td>
                    <Badge tone={user.active ? "ok" : "neutral"}>
                      {user.active ? "active" : "deactivated"}
                    </Badge>
                    {user.mustChangePassword ? (
                      <Badge tone="warn">default password</Badge>
                    ) : null}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <form action={setUserActiveAction} style={{ display: "inline" }}>
                      <input type="hidden" name="userId" value={user.id} />
                      <input type="hidden" name="active" value={String(!user.active)} />
                      <Button variant="ghost" size="sm" type="submit">
                        {user.active ? "Deactivate" : "Reactivate"}
                      </Button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Add a user.">
          <form action={addUserAction} className="row">
            <Input label="Username" name="username" mono />
            <Input label="Display name" name="displayName" />
            <Input
              label="Temporary password"
              name="password"
              type="password"
              hint="They change it on first sign-in."
            />
            <Select
              label="Role"
              name="role"
              options={[
                { value: roles.viewer, label: "Viewer" },
                { value: roles.operator, label: "Operator" },
                { value: roles.admin, label: "Admin" },
              ]}
            />
            <Button type="submit">Create user</Button>
          </form>
        </Card>

        <Card
          title="Single sign-on."
          actions={
            <Link href="/settings/connections?tab=new&capability=identity_provider">
              <Button size="sm" variant="secondary">
                Add a provider
              </Button>
            </Link>
          }
          flush
        >
          <table className="tpx-table">
            <thead>
              <tr>
                <th>Provider</th>
                <th>Key</th>
                <th>Issuer</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {providers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="dim">
                    No providers. An identity provider needs a client id and
                    secret, which makes it a Connection —{" "}
                    <Link href="/settings/connections?tab=new&capability=identity_provider">
                      add one from the catalog
                    </Link>
                    . Any OIDC-compliant issuer works, Custom included.
                  </td>
                </tr>
              ) : (
                providers.map((provider) => (
                  <tr key={provider.id}>
                    <td>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <ServiceMark
                          name={provider.label}
                          src={
                            typeof provider.config["logoUrl"] === "string"
                              ? provider.config["logoUrl"]
                              : null
                          }
                          size={22}
                        />
                        {provider.label}
                      </span>
                    </td>
                    <td>
                      <span className="project-key">{provider.slug}</span>
                    </td>
                    <td className="mono dim" style={{ fontSize: 11.5 }}>
                      {provider.fingerprint ??
                        (typeof provider.config["issuer"] === "string"
                          ? provider.config["issuer"]
                          : provider.connectorId)}
                    </td>
                    <td>
                      <Badge tone={provider.status === "active" ? "ok" : "neutral"}>
                        {provider.status}
                      </Badge>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <Link
                        href={`/settings/connections/setup?account=${provider.id}`}
                      >
                        <Button variant="ghost" size="sm">
                          Manage
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <p
            className="dim"
            style={{
              font: "var(--text-small)",
              padding: "var(--space-3) var(--space-4)",
              margin: 0,
              borderTop: "1px solid var(--border-1)",
            }}
          >
            Redirect URI to configure at the provider:{" "}
            <span className="mono">
              {"<origin>"}/api/auth/oidc/{"<connection-id>"}/callback
            </span>{" "}
            — the exact URL is shown on each connection. First-time SSO users
            land as Viewers; promote them above.
          </p>
        </Card>

      </div>
    </>
  );
}
