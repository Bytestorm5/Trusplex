/**
 * Account fingerprinting (spec §8.4): a stable vendor-side identifier used
 * for duplicate detection, credential-swap detection, and rate-limit
 * bucketing.
 *
 * For GitHub that is the host plus the authenticated account's numeric id —
 * the id rather than the login, because logins are renameable and a rename
 * is not "this credential now points somewhere else".
 */

import { AuthError } from "@trusplex/kernel";
import type { GitHubClient } from "./client.js";

interface GitHubUser {
  id?: number;
  login?: string;
}

export async function identifyAccount(
  client: GitHubClient,
): Promise<string | null> {
  const host = client.host();
  try {
    const { body } = await client.request<GitHubUser>("/user");
    if (body?.id !== undefined) {
      return `${host}/${body.login ?? "user"}#${body.id}`;
    }
    return null;
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    // A GitHub App installation token is valid but has no user behind it:
    // /user 403s while /installation/repositories works. Verify the
    // credential on that endpoint and admit there is no stable identity
    // rather than inventing one — null is a documented answer (spec §8.4).
    await client.request<unknown>("/installation/repositories", {
      query: { per_page: 1 },
    });
    return null;
  }
}
