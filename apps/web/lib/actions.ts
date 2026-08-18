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
  asConnectorId,
  asProjectId,
  type ConnectorManifest,
  type Credentials,
  ValidationError,
} from "@trusplex/kernel";
import { type RoleId } from "@trusplex/engine";
import { engine } from "./engine";
import { SESSION_COOKIE, requireUser } from "./session";
import { errorMessage } from "./format";
import { EMAIL_WIZARD_FIELDS, emailWizardInputFrom } from "./email-wizard";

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

// ── Deployments ──────────────────────────────────────────────────────

/**
 * Point a workload's traffic at a release. The engine recomputes the plan
 * before writing — blockers refuse, irreversibility lands in the audit
 * note — so a confirm dialog that went stale cannot decide the write.
 */
export async function applyReleaseAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const project = eng.defaultProject();
  const workloadUrn = str(data, "workloadUrn");
  const back = `/deployments/workload?urn=${encodeURIComponent(workloadUrn)}`;
  try {
    await eng.deployments.applyRelease(
      auth,
      project.id,
      workloadUrn as never,
      str(data, "releaseUrn") as never,
    );
  } catch (error) {
    backWithError(back, error);
  }
  revalidatePath("/deployments");
  redirect(back);
}

/** Set or remove one plaintext env var (capability spec §6.1: plaintext-only). */
export async function deploymentEnvAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const project = eng.defaultProject();
  const workloadUrn = str(data, "workloadUrn");
  const back = `/deployments/workload?urn=${encodeURIComponent(workloadUrn)}`;
  try {
    const op = str(data, "op");
    const key = str(data, "key");
    const outcome = await eng.deployments.setEnvVars(
      auth,
      project.id,
      workloadUrn as never,
      [
        op === "remove"
          ? { op: "remove", key }
          : {
              op: "set",
              key,
              // Deliberately un-trimmed: env values may end in whitespace.
              value: { kind: "literal", value: String(data.get("value") ?? "") },
            },
      ],
    );
    if (!outcome.deployed) {
      // §6.1 rule 4: saved but not serving is a drift state, not a success.
      redirect(
        `${back}&notice=${encodeURIComponent(
          "Saved, but not serving yet — this provider needs a separate deploy before the new values ship.",
        )}`,
      );
    }
  } catch (error) {
    if (isRedirect(error)) throw error;
    backWithError(back, error);
  }
  revalidatePath("/deployments");
  redirect(back);
}

/**
 * Apply the email wizard. The engine recomputes the plan from the live
 * zone before writing, so a preview that went stale cannot decide writes;
 * every record change goes through dns.requestEdit (audit + propagation).
 */
export async function emailWizardApplyAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const project = eng.defaultProject();
  const zoneUrn = str(data, "zoneUrn");
  const params = new URLSearchParams({ zone: zoneUrn });
  for (const field of EMAIL_WIZARD_FIELDS) {
    const value = str(data, field);
    if (value !== "") params.set(field, value);
  }
  try {
    const input = emailWizardInputFrom(zoneUrn, (key) => str(data, key));
    const result = await eng.wizards.applyEmailSetup(auth, project.id, input);
    const written = result.applied.filter((entry) => entry.change !== null).length;
    params.set("done", String(written));
  } catch (error) {
    if (isRedirect(error)) throw error;
    params.set("error", errorMessage(error));
    redirect(`/dns/email?${params.toString()}`);
  }
  revalidatePath("/dns/email");
  revalidatePath("/dns/records");
  redirect(`/dns/email?${params.toString()}`);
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

/**
 * Non-secret settings, read from `config.<key>` fields the MANIFEST
 * declared. The app never names a vendor's settings itself — that
 * knowledge belongs to the connector (spec §9.1).
 */
function configOf(
  data: FormData,
  manifest: ConnectorManifest,
): Record<string, unknown> {
  const config: Record<string, unknown> = {};
  for (const field of manifest.configFields ?? []) {
    const value = String(data.get(`config.${field.key}`) ?? "").trim();
    if (value === "") continue;
    config[field.key] = value;
  }
  return config;
}

/**
 * The credential the form carries, in whatever shape this connector
 * accepts. `null` means "nothing was entered": on create that is only
 * legal when the connector says the credential is optional, and on update
 * it means keep the current one.
 */
function credentialsOf(
  data: FormData,
  manifest: ConnectorManifest,
): Credentials | null {
  const kinds = manifest.credentialKinds;
  const token = str(data, "token");
  const keyId = str(data, "keyId");
  const secret = str(data, "secret");
  const email = str(data, "email");

  if (kinds.includes("api_token") && token !== "") {
    return { kind: "api_token", token };
  }
  if (kinds.includes("key_pair") && keyId !== "") {
    // The secret may legitimately be empty: a public OAuth client has none.
    return { kind: "key_pair", keyId, secret };
  }
  if (kinds.includes("email_key") && email !== "" && token !== "") {
    return { kind: "email_key", email, key: token };
  }
  return null;
}

export async function addAccountAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const connectorId = str(data, "connectorId");
  const back = `/settings/connections/setup?connector=${connectorId}`;
  try {
    await eng.auth.require(auth, "trusplex.accounts.manage");
    const manifest = eng.registry.get(asConnectorId(connectorId)).manifest;
    const entered = credentialsOf(data, manifest);
    if (!entered && !manifest.credentialKinds.includes("none")) {
      throw new ValidationError(
        `${manifest.displayName} needs a credential before it can be verified.`,
      );
    }
    const enabledCapabilities = capsOf(data);

    const { account, duplicateOf } = await eng.accounts.add({
      connectorId: asConnectorId(connectorId),
      label: str(data, "label"),
      ...(str(data, "slug") ? { slug: str(data, "slug") } : {}),
      description: str(data, "description"),
      credentials: entered ?? { kind: "none" },
      config: configOf(data, manifest),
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
    const manifest = eng.registry.get(before.connectorId).manifest;

    await eng.accounts.update(accountId, {
      label: str(data, "label"),
      slug: str(data, "slug") || before.slug,
      description: str(data, "description"),
      config: configOf(data, manifest),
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
    const rotated = credentialsOf(data, manifest);
    if (rotated) {
      await eng.accounts.rotateCredentials(accountId, rotated, {
        confirmSwap: data.get("confirmSwap") === "on",
      });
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

// ── monitoring ───────────────────────────────────────────────────────

const monitoringBack = (data: FormData): string =>
  `/monitoring?project=${encodeURIComponent(str(data, "projectId"))}`;

export async function monitoringRefreshAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const back = monitoringBack(data);
  try {
    await eng.monitoring.refresh(auth, asProjectId(str(data, "projectId")));
  } catch (error) {
    backWithError(back, error);
  }
  revalidatePath("/monitoring");
  redirect(back);
}

export async function monitoringNoteAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const back = monitoringBack(data);
  try {
    await eng.monitoring.setNote(
      auth,
      asProjectId(str(data, "projectId")),
      str(data, "target"),
      String(data.get("note") ?? ""),
    );
  } catch (error) {
    backWithError(back, error);
  }
  revalidatePath("/monitoring");
  redirect(back);
}

export async function watchServiceAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const back = monitoringBack(data);
  try {
    const accountId = str(data, "accountId");
    await eng.monitoring.watch(auth, asProjectId(str(data, "projectId")), {
      connectorId: asConnectorId(str(data, "connectorId")),
      accountId: accountId === "" ? null : asAccountId(accountId),
      service: str(data, "service"),
      ...(str(data, "name") ? { name: str(data, "name") } : {}),
    });
  } catch (error) {
    backWithError(back, error);
  }
  revalidatePath("/monitoring");
  redirect(
    `${monitoringBack(data)}&saved=${encodeURIComponent("Now watching it.")}`,
  );
}

export async function unwatchServiceAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const back = monitoringBack(data);
  try {
    await eng.monitoring.unwatch(
      auth,
      asProjectId(str(data, "projectId")),
      str(data, "monitorId"),
    );
  } catch (error) {
    backWithError(back, error);
  }
  revalidatePath("/monitoring");
  redirect(
    `${monitoringBack(data)}&saved=${encodeURIComponent("Stopped watching it.")}`,
  );
}

// ── projects (repositories imported through Git connections) ─────────

export async function importRepositoriesAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  const accountId = asAccountId(str(data, "accountId"));
  const back = `/projects?connection=${accountId}`;
  let imported = 0;
  try {
    const fullNames = data
      .getAll("repository")
      .map((value) => String(value))
      .filter(Boolean);
    const results = await eng.git.importRepositories(auth, {
      accountId,
      fullNames,
    });
    imported = results.filter((result) => !result.alreadyImported).length;
  } catch (error) {
    backWithError(back, error);
  }
  revalidatePath("/projects");
  redirect(
    `/projects?saved=${encodeURIComponent(
      imported === 0
        ? "Already imported — nothing changed."
        : `Imported ${imported} repositor${imported === 1 ? "y" : "ies"}.`,
    )}`,
  );
}

export async function syncProjectAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  try {
    await eng.git.syncProject(auth, asProjectId(str(data, "projectId")));
  } catch (error) {
    backWithError("/projects", error);
  }
  revalidatePath("/projects");
  redirect("/projects");
}

export async function removeProjectAction(data: FormData): Promise<void> {
  const { auth } = await requireUser();
  const eng = await engine();
  try {
    await eng.git.removeProject(auth, asProjectId(str(data, "projectId")));
  } catch (error) {
    backWithError("/projects", error);
  }
  revalidatePath("/projects");
  redirect(
    `/projects?saved=${encodeURIComponent("Project removed. The repository is untouched.")}`,
  );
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
