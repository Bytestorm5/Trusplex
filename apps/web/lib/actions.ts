"use server";

/**
 * Every mutation in the dashboard goes through these server actions, and
 * every action is a thin shell: resolve the session, call the engine,
 * redirect. No business logic lives here (spec §9.1).
 */

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  asAccountId,
  asCapability,
  type Credentials,
} from "@trusplex/kernel";
import { type RoleId } from "@trusplex/engine";
import { engine } from "./engine";
import { SESSION_COOKIE, requireUser } from "./session";
import { errorMessage } from "./format";

const str = (data: FormData, key: string): string =>
  String(data.get(key) ?? "").trim();

async function setSessionCookie(token: string): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 12 * 60 * 60,
  });
}

function backWithError(path: string, error: unknown): never {
  redirect(`${path}?error=${encodeURIComponent(errorMessage(error))}`);
}

// ── auth ─────────────────────────────────────────────────────────────

export async function loginAction(data: FormData): Promise<void> {
  const eng = await engine();
  try {
    const { token, user } = await eng.auth.login(
      str(data, "username"),
      str(data, "password"),
    );
    await setSessionCookie(token);
    redirect(user.mustChangePassword ? "/change-password" : "/");
  } catch (error) {
    if (isRedirect(error)) throw error;
    backWithError("/login", error);
  }
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const eng = await engine();
    await eng.auth.logout(token);
    jar.delete(SESSION_COOKIE);
  }
  redirect("/login");
}

export async function changePasswordAction(data: FormData): Promise<void> {
  const { user } = await requireUser({ allowForcedPassword: true });
  const eng = await engine();
  try {
    await eng.auth.users.changePassword(
      user.id,
      str(data, "current"),
      str(data, "next"),
    );
  } catch (error) {
    backWithError("/change-password", error);
  }
  redirect("/");
}

// ── DNS ──────────────────────────────────────────────────────────────

export async function dnsEditAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const project = eng.defaultProject();
  const kind = str(data, "kind") as "create" | "update" | "delete";
  const zoneUrn = str(data, "zoneUrn");
  const back = `/dns/records?zone=${encodeURIComponent(zoneUrn)}`;
  try {
    const ttlRaw = str(data, "ttl");
    const priorityRaw = str(data, "priority");
    const fields = {
      name: str(data, "name"),
      type: str(data, "type") as never,
      content: str(data, "content"),
      ttl: ttlRaw === "" || ttlRaw === "auto" ? null : Number(ttlRaw),
      ...(priorityRaw !== "" ? { priority: Number(priorityRaw) } : {}),
    };
    const proxied = data.get("proxied");
    const ext =
      proxied !== null ? { ext: { "ext.cloudflare.proxied": proxied === "on" } } : {};

    if (kind === "create") {
      await eng.dns.requestEdit(auth, project.id, {
        kind: "create",
        zone: zoneUrn as never,
        input: { ...fields, ...ext },
      });
    } else if (kind === "update") {
      await eng.dns.requestEdit(auth, project.id, {
        kind: "update",
        record: str(data, "recordUrn") as never,
        patch: { ...fields, ...ext },
      });
    } else {
      await eng.dns.requestEdit(auth, project.id, {
        kind: "delete",
        record: str(data, "recordUrn") as never,
      });
    }
  } catch (error) {
    backWithError(back, error);
  }
  revalidatePath("/dns/records");
  redirect(back);
}

// ── domains ──────────────────────────────────────────────────────────

export async function registerDomainAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const project = eng.defaultProject();
  const domain = str(data, "domain");
  const back = `/search?${str(data, "query")}`;
  try {
    await eng.search.register(auth, project.id, {
      domain,
      accountId: asAccountId(str(data, "accountId")),
    });
  } catch (error) {
    backWithError(back, error);
  }
  redirect(`${back}&registered=${encodeURIComponent(domain)}`);
}

// ── connections ──────────────────────────────────────────────────────

/** The selected capabilities a setup form carries (hidden `caps` field). */
function capsOf(data: FormData): ReturnType<typeof asCapability>[] {
  return str(data, "caps")
    .split(",")
    .filter(Boolean)
    .map((capability) => asCapability(capability));
}

export async function addAccountAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const connectorId = str(data, "connectorId");
  const back = `/settings/connections/setup?connector=${connectorId}`;
  try {
    await eng.auth.require(auth, "trusplex.accounts.manage");
    const kind = str(data, "credentialKind") || "api_token";
    const credentials: Credentials =
      kind === "email_key"
        ? { kind: "email_key", email: str(data, "email"), key: str(data, "key") }
        : { kind: "api_token", token: str(data, "token") };
    const config: Record<string, unknown> = {};
    const cfAccount = str(data, "cloudflareAccountId");
    if (cfAccount) config["cloudflareAccountId"] = cfAccount;
    const enabledCapabilities = capsOf(data);

    const { account, duplicateOf } = await eng.accounts.add({
      connectorId: connectorId as never,
      label: str(data, "label"),
      description: str(data, "description"),
      credentials,
      config,
      ...(enabledCapabilities.length > 0 ? { enabledCapabilities } : {}),
    });
    // Bind exactly the capabilities the user selected — a connection may be
    // able to do more than the operator wants it doing here.
    const project = eng.defaultProject();
    for (const capability of account.enabledCapabilities) {
      await eng.bindings.bind({
        projectId: project.id,
        capability: asCapability(capability),
        accountId: account.id,
      });
    }
    revalidatePath("/settings/connections");
    if (duplicateOf.length > 0) {
      redirect(
        `/settings/connections?tab=connected&warning=${encodeURIComponent(
          `Heads up: this connection fingerprints identically to ${duplicateOf
            .map((d) => d.label)
            .join(", ")} — legitimate for agency/client setups, but rate limits are shared.`,
        )}`,
      );
    }
  } catch (error) {
    if (isRedirect(error)) throw error;
    backWithError(back, error);
  }
  redirect(
    `/settings/connections?tab=connected&saved=${encodeURIComponent("Connection added.")}`,
  );
}

export async function updateAccountAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const accountId = asAccountId(str(data, "accountId"));
  const back = `/settings/connections/setup?account=${accountId}`;
  try {
    await eng.auth.require(auth, "trusplex.accounts.manage");
    const enabledCapabilities = capsOf(data);
    const before = eng.accounts.get(accountId);

    await eng.accounts.update(accountId, {
      label: str(data, "label"),
      description: str(data, "description"),
      ...(enabledCapabilities.length > 0 ? { enabledCapabilities } : {}),
    });

    // Keep single-project bindings in step with the selection.
    const project = eng.defaultProject();
    if (enabledCapabilities.length > 0) {
      const now = new Set<string>(enabledCapabilities);
      for (const capability of before.enabledCapabilities) {
        if (!now.has(capability)) {
          await eng.bindings.unbind({
            projectId: project.id,
            capability: asCapability(capability),
            accountId,
          });
        }
      }
      for (const capability of enabledCapabilities) {
        await eng.bindings.bind({
          projectId: project.id,
          capability,
          accountId,
        });
      }
    }

    // Optional credential rotation, with the §8.4 swap gate.
    const token = str(data, "token");
    if (token) {
      await eng.accounts.rotateCredentials(
        accountId,
        { kind: "api_token", token },
        { confirmSwap: data.get("confirmSwap") === "on" },
      );
    }
  } catch (error) {
    if (isRedirect(error)) throw error;
    backWithError(back, error);
  }
  revalidatePath("/settings/connections");
  redirect(
    `/settings/connections?tab=connected&saved=${encodeURIComponent("Connection updated.")}`,
  );
}

export async function removeAccountAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const accountId = asAccountId(str(data, "accountId"));
  try {
    await eng.auth.require(auth, "trusplex.accounts.manage");
    // Bindings die with the connection.
    const project = eng.defaultProject();
    const account = eng.accounts.get(accountId);
    for (const capability of account.enabledCapabilities) {
      await eng.bindings.unbind({
        projectId: project.id,
        capability: asCapability(capability),
        accountId,
      });
    }
    await eng.accounts.remove(accountId);
  } catch (error) {
    backWithError(`/settings/connections?tab=connected`, error);
  }
  revalidatePath("/settings/connections");
  redirect(
    `/settings/connections?tab=connected&saved=${encodeURIComponent("Connection deleted.")}`,
  );
}

// ── access (users, roles, SSO) ───────────────────────────────────────

export async function addUserAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  try {
    await eng.auth.require(auth, "trusplex.users.manage");
    const user = await eng.auth.users.create({
      username: str(data, "username"),
      password: str(data, "password"),
      displayName: str(data, "displayName") || str(data, "username"),
    });
    const role = str(data, "role") as RoleId;
    await eng.auth.grantRole(
      user.id,
      role,
      auth.kind === "user" ? auth.userId : "system",
    );
  } catch (error) {
    backWithError("/settings/access", error);
  }
  revalidatePath("/settings/access");
  redirect("/settings/access");
}

export async function setUserActiveAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  try {
    await eng.auth.require(auth, "trusplex.users.manage");
    await eng.auth.users.setActive(
      str(data, "userId"),
      str(data, "active") === "true",
    );
  } catch (error) {
    backWithError("/settings/access", error);
  }
  revalidatePath("/settings/access");
  redirect("/settings/access");
}

export async function addOidcProviderAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  try {
    await eng.auth.require(auth, "trusplex.auth.manage");
    const secret = str(data, "clientSecret");
    await eng.auth.oidc.addProvider({
      name: str(data, "name"),
      issuer: str(data, "issuer"),
      clientId: str(data, "clientId"),
      clientSecret: secret === "" ? null : secret,
      ...(str(data, "scopes") ? { scopes: str(data, "scopes") } : {}),
    });
  } catch (error) {
    backWithError("/settings/access", error);
  }
  revalidatePath("/settings/access");
  redirect("/settings/access");
}

export async function removeOidcProviderAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  try {
    await eng.auth.require(auth, "trusplex.auth.manage");
    await eng.auth.oidc.removeProvider(str(data, "providerId"));
  } catch (error) {
    backWithError("/settings/access", error);
  }
  revalidatePath("/settings/access");
  redirect("/settings/access");
}

// Next encodes redirect() as a thrown error; don't swallow it.
function isRedirect(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    String((error as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")
  );
}
