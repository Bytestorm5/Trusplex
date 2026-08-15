import { redirect } from "next/navigation";
import { Button, Card, Input, ServiceMark, StructuralRule, Wordmark } from "@trusplex/ui";
import { engine } from "@/lib/engine";
import { currentUser } from "@/lib/session";
import { loginAction } from "@/lib/actions";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await currentUser()) redirect("/");
  const { error } = await searchParams;
  const eng = await engine();
  const providers = eng.auth.federated.listPublic();
  const stillDefault =
    eng.auth.users.byUsername("admin")?.mustChangePassword === true;

  return (
    <div className="login-wrap">
      <div className="login-card">
        <Wordmark size={26} />
        <Card title="Sign in.">
          <div className="form-grid">
            {error ? <div className="banner banner--error">{error}</div> : null}
            {stillDefault ? (
              <p className="dim" style={{ font: "var(--text-small)", margin: 0 }}>
                First run: sign in with <span className="mono">admin</span> /{" "}
                <span className="mono">admin</span>. You will be asked to change
                it immediately.
              </p>
            ) : null}
            <form action={loginAction} className="form-grid">
              <Input label="Username" name="username" mono placeholder="admin" />
              <Input
                label="Password"
                name="password"
                type="password"
                placeholder="••••••••"
              />
              <Button type="submit">Sign in</Button>
            </form>
            {providers.length > 0 ? (
              <>
                <StructuralRule />
                <div className="form-grid">
                  {providers.map((provider) => (
                    <a key={provider.id} href={`/api/auth/oidc/${provider.id}/start`}>
                      <Button variant="secondary" style={{ width: "100%" }}>
                        <ServiceMark
                          name={provider.name}
                          src={provider.logoUrl}
                          size={18}
                        />
                        Continue with {provider.name}
                      </Button>
                    </a>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  );
}
