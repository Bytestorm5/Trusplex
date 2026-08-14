import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { AuthContext, UserRow } from "@trusplex/engine";
import { engine } from "./engine";

export const SESSION_COOKIE = "trusplex_session";

export interface CurrentUser {
  user: UserRow;
  auth: AuthContext;
  held: Set<string>;
}

/** The signed-in user, or null. Never throws. */
export async function currentUser(): Promise<CurrentUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const eng = await engine();
    const auth = eng.auth.contextFor(token);
    if (auth.kind !== "user") return null;
    const user = eng.auth.users.byId(auth.userId);
    const held = new Set(await eng.auth.heldKeys(auth));
    return { user, auth, held };
  } catch {
    return null;
  }
}

/** Redirects to /login when signed out; forces the password change first. */
export async function requireUser(options: { allowForcedPassword?: boolean } = {}): Promise<CurrentUser> {
  const current = await currentUser();
  if (!current) redirect("/login");
  if (current.user.mustChangePassword && !options.allowForcedPassword) {
    redirect("/change-password");
  }
  return current;
}
