/**
 * Static manifest for the Custom Git remote.
 *
 * Every category with many explicit vendors needs one connector that is
 * bound to none of them: self-hosted Gitea, Forgejo, a GitLab instance
 * behind a VPN, or a plain `git-http-backend` on a box. Without it the
 * catalog quietly asserts that the only Git that exists is the Git we
 * shipped a logo for.
 */

import {
  type ConnectorManifest,
  asConnectorId,
} from "@trusplex/kernel";
import { GIT_TRANSPORT } from "@trusplex/capability-git-transport";

export const gitRemoteManifest: ConnectorManifest = {
  id: asConnectorId("git-remote"),
  displayName: "Custom Git remote",
  capabilities: [GIT_TRANSPORT],
  linkedWrites: [],
  extensions: { [GIT_TRANSPORT]: [] },
  // `none` alongside real kinds means the credential is OPTIONAL: a public
  // remote needs none. It is not the ADR-0009 in-house marker, which is
  // `["none"]` alone.
  credentialKinds: ["none", "api_token", "key_pair"],
  credentialLabels: {
    apiToken: "Access token (optional)",
    keyId: "Username",
    secret: "Password or token",
  },
  configFields: [
    {
      key: "remotes",
      label: "Repository URLs",
      kind: "multiline_list",
      required: true,
      placeholder: "https://git.example.com/srv/thing.git",
      hint: "One HTTPS clone URL per line. A bare remote cannot be asked what it holds, so name them here.",
    },
  ],
  catalog: {
    description:
      "Any Git host or bare remote reachable over smart HTTP — self-hosted Gitea, Forgejo, GitLab, or git-http-backend. Repositories are named by URL; refs and fetch use the wire protocol.",
    docsUrl: "https://git-scm.com/docs/http-protocol",
    icon: "git",
  },
  credentialSetup: {
    instructions: [
      "Public remotes need no credential at all — leave the fields empty.",
      "For a private remote, use a read-only token or a username and password.",
      "The first remote is probed over git-upload-pack before anything is stored.",
    ],
  },
};
