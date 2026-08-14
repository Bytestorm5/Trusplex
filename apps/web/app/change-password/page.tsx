import { Button, Card, Input, Wordmark } from "@trusplex/ui";
import { requireUser } from "@/lib/session";
import { changePasswordAction } from "@/lib/actions";

export const dynamic = "force-dynamic";

export default async function ChangePasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { user } = await requireUser({ allowForcedPassword: true });
  const { error } = await searchParams;

  return (
    <div className="login-wrap">
      <div className="login-card">
        <Wordmark size={26} />
        <Card title="Change your password.">
          <div className="form-grid">
            {user.mustChangePassword ? (
              <p className="dim" style={{ font: "var(--text-small)", margin: 0 }}>
                The default credential is not a credential. Pick a real one
                before touching anything.
              </p>
            ) : null}
            {error ? <div className="banner banner--error">{error}</div> : null}
            <form action={changePasswordAction} className="form-grid">
              <Input label="Current password" name="current" type="password" />
              <Input
                label="New password"
                name="next"
                type="password"
                hint="At least 8 characters."
              />
              <Button type="submit">Change password</Button>
            </form>
          </div>
        </Card>
      </div>
    </div>
  );
}
