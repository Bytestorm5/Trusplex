/**
 * Runs the capability-shipped conformance suite (spec §6) against recorded
 * fixtures. The suite comes from the capability package; this file only
 * supplies the harness.
 */

import { runGitTransportConformance } from "@trusplex/capability-git-transport/testing";
import { asAccountId, asCapability, makeUrn } from "@trusplex/kernel";
import github from "../src/index.js";
import { FakeGitHub, repository } from "./fake-github.js";
import { makeCtx } from "./support.js";

const TOKEN = "ghp_acme";
const ACCOUNT = "acct_01acme";

function makeInstance() {
  const fake = new FakeGitHub();
  fake.addToken(TOKEN, {
    user: { id: 4711, login: "bytestorm5" },
    repositories: [
      repository("Bytestorm5/Trusplex"),
      repository("Bytestorm5/alfiz", { visibility: "public", private: false }),
    ],
  });
  return github.create(
    makeCtx({ accountId: ACCOUNT, token: TOKEN, fetch: fake.fetch }),
  );
}

runGitTransportConformance("github (recorded fixtures)", {
  make: async () => ({
    instance: makeInstance(),
    repositoryFullName: "Bytestorm5/Trusplex",
    branchName: "main",
    // GitHub provider ids are the repository's full name.
    ghostRepositoryUrn: makeUrn({
      accountId: asAccountId(ACCOUNT),
      capability: asCapability("git_transport"),
      resourceType: "repository",
      providerResourceId: "Bytestorm5/does-not-exist",
    }),
  }),
});
