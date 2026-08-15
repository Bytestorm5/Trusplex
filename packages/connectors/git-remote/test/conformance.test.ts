/**
 * The same capability suite the GitHub connector runs, against a bare
 * remote. If git_transport could not be satisfied by `info/refs` alone, it
 * would have a vendor API smuggled into it — this file is that check.
 */

import { runGitTransportConformance } from "@trusplex/capability-git-transport/testing";
import { asAccountId, asCapability, makeUrn } from "@trusplex/kernel";
import gitRemote from "../src/index.js";
import { FakeGitServer } from "./fake-server.js";
import { makeCtx } from "./support.js";

const ACCOUNT = "acct_01selfhosted";
const CLONE_URL = "https://git.example.com/srv/thing.git";

function makeInstance() {
  const server = new FakeGitServer();
  server.add(CLONE_URL, {
    refs: {
      "refs/heads/main": "a".repeat(40),
      "refs/tags/v2.0.0": "c".repeat(40),
    },
    head: "refs/heads/main",
  });
  return gitRemote.create(
    makeCtx({
      accountId: ACCOUNT,
      fetch: server.fetch,
      config: { remotes: CLONE_URL },
    }),
  );
}

runGitTransportConformance("git-remote (recorded fixtures)", {
  make: async () => ({
    instance: makeInstance(),
    repositoryFullName: "git.example.com/srv/thing",
    branchName: "main",
    ghostRepositoryUrn: makeUrn({
      accountId: asAccountId(ACCOUNT),
      capability: asCapability("git_transport"),
      resourceType: "repository",
      providerResourceId: "git.example.com/srv/absent",
    }),
  }),
});
