/**
 * Shared between the server page (which precomputes every link) and the
 * client picker (which looks one up). It lives outside the "use client"
 * module on purpose: a function exported from a client module cannot be
 * called on the server, and the two halves must agree on the key exactly.
 */

export interface SetupLink {
  url: string;
  prefilled: boolean;
  note?: string;
}

/** Order-independent key for a capability selection. */
export const linkKeyOf = (capabilities: readonly string[]): string =>
  [...capabilities].sort().join(",");
