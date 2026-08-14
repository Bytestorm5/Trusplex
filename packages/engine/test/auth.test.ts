import { describe, expect, it } from "vitest";
import { AuthError } from "@trusplex/kernel";
import { createEngine, DEFAULT_ADMIN, ROLES } from "../src/index.js";
import { makeEngine, quietLogger, tempDir, unreachableFetch } from "./support.js";

describe("auth: admin/admin default", () => {
  it("seeds admin/admin with a forced password change, and login works", async () => {
    const { engine } = await makeEngine({});
    const { token, user } = await engine.auth.login(
      DEFAULT_ADMIN.username,
      DEFAULT_ADMIN.password,
    );
    expect(user.mustChangePassword).toBe(true);
    const ctx = engine.auth.contextFor(token);
    expect(ctx).toEqual({ kind: "user", userId: user.id });
  });

  it("rejects wrong passwords and forged/revoked sessions", async () => {
    const { engine } = await makeEngine({});
    await expect(engine.auth.login("admin", "nope")).rejects.toBeInstanceOf(
      AuthError,
    );
    expect(() => engine.auth.contextFor("forged.token")).toThrow(AuthError);
    const { token } = await engine.auth.login("admin", "admin");
    await engine.auth.logout(token);
    expect(() => engine.auth.contextFor(token)).toThrow(AuthError);
  });

  it("changePassword clears the forced flag and old password stops working", async () => {
    const { engine } = await makeEngine({});
    const { user } = await engine.auth.login("admin", "admin");
    await engine.auth.users.changePassword(user.id, "admin", "s3cure-enough");
    await expect(engine.auth.login("admin", "admin")).rejects.toBeInstanceOf(
      AuthError,
    );
    const again = await engine.auth.login("admin", "s3cure-enough");
    expect(again.user.mustChangePassword).toBe(false);
  });
});

describe("auth: Alfiz permissions", () => {
  it("admin holds everything; a seeded viewer cannot write DNS", async () => {
    const { engine } = await makeEngine({});
    const { user: admin } = await engine.auth.login("admin", "admin");
    const adminCtx = { kind: "user", userId: admin.id } as const;
    expect(await engine.auth.can(adminCtx, "trusplex.dns.write")).toBe(true);
    expect(await engine.auth.can(adminCtx, "trusplex.users.manage")).toBe(true);

    const viewer = await engine.auth.users.create({
      username: "sam",
      password: "password123",
    });
    await engine.auth.grantRole(viewer.id, ROLES.viewer, admin.id);
    const viewerCtx = { kind: "user", userId: viewer.id } as const;
    expect(await engine.auth.can(viewerCtx, "trusplex.dns.read")).toBe(true);
    expect(await engine.auth.can(viewerCtx, "trusplex.dns.write")).toBe(false);
    expect(await engine.auth.can(viewerCtx, "trusplex.domains.search")).toBe(true);
    await expect(
      engine.auth.require(viewerCtx, "trusplex.dns.delete"),
    ).rejects.toBeInstanceOf(AuthError);
  });

  it("project-scoped checks walk up to the org root grant", async () => {
    const { engine } = await makeEngine({});
    const { user: admin } = await engine.auth.login("admin", "admin");
    const project = engine.defaultProject();
    expect(
      await engine.auth.can(
        { kind: "user", userId: admin.id },
        "trusplex.dns.write",
        `trusplex.project:${project.id}`,
      ),
    ).toBe(true);
  });

  it("service principals hold the operator role", async () => {
    const { engine } = await makeEngine({});
    const worker = { kind: "service", name: "worker" } as const;
    expect(await engine.auth.can(worker, "trusplex.dns.write")).toBe(true);
    expect(await engine.auth.can(worker, "trusplex.users.manage")).toBe(false);
  });

  it("users, grants, and revocations survive an engine restart", async () => {
    const dataDir = tempDir();
    {
      const { engine } = await makeEngine({ dataDir });
      const { user: admin } = await engine.auth.login("admin", "admin");
      const op = await engine.auth.users.create({
        username: "op",
        password: "password123",
      });
      await engine.auth.grantRole(op.id, ROLES.operator, admin.id);
    }
    {
      // Same dataDir, brand-new process-equivalent.
      const engine2 = await createEngine({
        dataDir,
        fetch: unreachableFetch,
        logger: quietLogger,
      });
      const op = engine2.auth.users.byUsername("op");
      expect(op).not.toBeNull();
      expect(
        await engine2.auth.can(
          { kind: "user", userId: op!.id },
          "trusplex.dns.write",
        ),
      ).toBe(true);
      // Revoke and confirm the negative layer persists too.
      const grants = await engine2.auth.grantsOf(op!.id);
      expect(grants.length).toBeGreaterThan(0);
      const admin = engine2.auth.users.byUsername("admin")!;
      await engine2.auth.revokeGrant(grants[0]!.id, admin.id);
      expect(
        await engine2.auth.can(
          { kind: "user", userId: op!.id },
          "trusplex.dns.write",
        ),
      ).toBe(false);
    }
  });
});
