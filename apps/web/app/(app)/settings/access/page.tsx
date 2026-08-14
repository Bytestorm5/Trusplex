import { Badge, Button, Card, Input, Select } from "@trusplex/ui";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import {
  addOidcProviderAction,
  addUserAction,
  removeOidcProviderAction,
  setUserActiveAction,
} from "@/lib/actions";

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
  const providers = eng.auth.oidc.listProviders();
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

        <Card title="Single sign-on (OIDC)." flush>
          <table className="tpx-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Issuer</th>
                <th>Client id</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {providers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="dim">
                    No providers. Any OIDC-compliant issuer works — Okta,
                    Entra, Google, Keycloak, Authentik…
                  </td>
                </tr>
              ) : (
                providers.map((provider) => (
                  <tr key={provider.id}>
                    <td>{provider.name}</td>
                    <td className="mono dim" style={{ fontSize: 11.5 }}>
                      {provider.issuer}
                    </td>
                    <td className="mono dim" style={{ fontSize: 11.5 }}>
                      {provider.clientId}
                    </td>
                    <td>
                      <Badge tone={provider.enabled ? "ok" : "neutral"}>
                        {provider.enabled ? "enabled" : "disabled"}
                      </Badge>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <form action={removeOidcProviderAction} style={{ display: "inline" }}>
                        <input type="hidden" name="providerId" value={provider.id} />
                        <Button variant="ghost" size="sm" type="submit">
                          Remove
                        </Button>
                      </form>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>

        <Card title="Add an OIDC provider.">
          <form action={addOidcProviderAction} className="row">
            <Input label="Name" name="name" placeholder="Okta" />
            <Input
              label="Issuer URL"
              name="issuer"
              mono
              placeholder="https://acme.okta.com"
              hint="Discovery is probed before saving."
            />
            <Input label="Client id" name="clientId" mono />
            <Input
              label="Client secret"
              name="clientSecret"
              type="password"
              mono
              hint="Empty for public clients (PKCE only)."
            />
            <Input
              label="Scopes"
              name="scopes"
              mono
              placeholder="openid email profile"
            />
            <Button type="submit">Add provider</Button>
          </form>
          <p className="dim" style={{ font: "var(--text-small)", marginBottom: 0 }}>
            Redirect URI to configure at the provider:{" "}
            <span className="mono">
              {"<origin>"}/api/auth/oidc/{"<provider-id>"}/callback
            </span>{" "}
            (shown per provider after adding). First-time SSO users land as
            Viewers; promote them above.
          </p>
        </Card>
      </div>
    </>
  );
}
