import { describe, expect, it } from "vitest";
import { gitRefSchema, gitRepositoryCoreSchema } from "./schema.js";

describe("git_transport core schemas", () => {
  it("accepts a canonical hosted repository", () => {
    const repository = gitRepositoryCoreSchema.parse({
      fullName: "Bytestorm5/Trusplex",
      owner: "Bytestorm5",
      name: "Trusplex",
      defaultBranch: "main",
      cloneUrl: "https://github.com/Bytestorm5/Trusplex.git",
      visibility: "private",
      description: null,
      webUrl: "https://github.com/Bytestorm5/Trusplex",
      archived: false,
      lastPushedAt: "2026-08-15T10:00:00.000Z",
    });
    expect(repository.defaultBranch).toBe("main");
  });

  it("accepts a bare remote: no owner, no web page, empty of commits", () => {
    const repository = gitRepositoryCoreSchema.parse({
      fullName: "git.example.com/srv/thing",
      owner: "",
      name: "thing",
      defaultBranch: null,
      cloneUrl: "https://git.example.com/srv/thing.git",
      visibility: "unknown",
      description: null,
      webUrl: null,
      archived: false,
      lastPushedAt: null,
    });
    expect(repository.owner).toBe("");
  });

  it("rejects an object id that is not a hash", () => {
    expect(() =>
      gitRefSchema.parse({
        name: "refs/heads/main",
        shortName: "main",
        kind: "branch",
        oid: "not-a-hash",
        peeled: null,
      }),
    ).toThrow();
  });
});
