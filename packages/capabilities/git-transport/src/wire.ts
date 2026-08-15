/**
 * The Git wire protocol, smart HTTP flavour — the part of this capability
 * that is genuinely standard and therefore belongs to the contract rather
 * than to any one connector.
 *
 * `GET {remote}/info/refs?service=git-upload-pack` answers with pkt-line
 * framed data (`git-http-backend`, GitHub, GitLab, Gitea, Forgejo, and a
 * bare `git daemon` behind a proxy all agree here). We speak v1 on purpose:
 * v2 requires a POST negotiation to list refs, and v1's advertisement is
 * universally served and enough to enumerate branches and tags.
 */

import { ValidationError } from "@trusplex/kernel";
import type { GitRef } from "./schema.js";

export const UPLOAD_PACK_SERVICE = "git-upload-pack";

const OID = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/** The ref-advertisement URL for a clone URL, `.git` suffix or not. */
export function refAdvertisementUrl(cloneUrl: string): string {
  const trimmed = cloneUrl.replace(/\/+$/, "");
  return `${trimmed}/info/refs?service=${UPLOAD_PACK_SERVICE}`;
}

/** `refs/heads/main` → `main`; leaves anything else intact. */
export function shortRefName(name: string): string {
  return name.replace(/^refs\/(heads|tags)\//, "");
}

export function classifyRef(name: string): GitRef["kind"] {
  if (name.startsWith("refs/heads/")) return "branch";
  if (name.startsWith("refs/tags/")) return "tag";
  return "other";
}

/**
 * Splits a pkt-line stream into payloads, dropping flush (`0000`) and
 * delimiter packets. Length prefixes count themselves — a lesson every
 * first implementation learns from an off-by-four.
 */
export function readPktLines(body: string): string[] {
  const lines: string[] = [];
  let offset = 0;
  while (offset + 4 <= body.length) {
    const header = body.slice(offset, offset + 4);
    const length = Number.parseInt(header, 16);
    if (Number.isNaN(length)) {
      throw new ValidationError(
        `Malformed pkt-line header ${JSON.stringify(header)} in ref advertisement`,
      );
    }
    // flush-pkt (0000) is a section boundary, not end of stream; 0001/0002
    // are delimiters and carry no payload.
    if (length < 4) {
      offset += 4;
      continue;
    }
    lines.push(body.slice(offset + 4, offset + length));
    offset += length;
  }
  return lines;
}

/**
 * Parses a `git-upload-pack` advertisement into refs.
 *
 * Handles the three things every real server does and no example ever
 * shows: the leading `# service=` banner, the capability list hidden after
 * a NUL on the first ref, and the `capabilities^{}` pseudo-ref an empty
 * repository advertises instead of any real ref.
 */
export function parseRefAdvertisement(body: string): GitRef[] {
  const payloads = readPktLines(body);
  const refs = new Map<string, GitRef>();
  const peeled = new Map<string, string>();

  for (const payload of payloads) {
    const line = payload.replace(/\n$/, "");
    if (line.startsWith("#")) continue; // "# service=git-upload-pack"
    if (line.startsWith("version ")) continue;
    if (line.startsWith("ERR ")) {
      throw new ValidationError(`Git remote refused: ${line.slice(4)}`);
    }
    const refPart = line.split("\0")[0] ?? "";
    const separator = refPart.indexOf(" ");
    if (separator <= 0) continue;
    const oid = refPart.slice(0, separator).trim();
    const name = refPart.slice(separator + 1).trim();
    if (!OID.test(oid)) continue;
    if (name === "capabilities^{}") continue; // empty repository
    if (name.endsWith("^{}")) {
      peeled.set(name.slice(0, -3), oid);
      continue;
    }
    refs.set(name, {
      name,
      shortName: shortRefName(name),
      kind: classifyRef(name),
      oid,
      peeled: null,
    });
  }

  return [...refs.values()].map((ref) => ({
    ...ref,
    peeled: peeled.get(ref.name) ?? null,
  }));
}

/**
 * `HEAD`'s symref target, when the server advertises one — the honest
 * source of a default branch for a bare remote that has no API to ask.
 */
export function defaultBranchFrom(body: string): string | null {
  for (const payload of readPktLines(body)) {
    const nul = payload.indexOf("\0");
    if (nul < 0) continue;
    const match = /symref=HEAD:([^ \0\n]+)/.exec(payload.slice(nul + 1));
    if (match?.[1]) return shortRefName(match[1]);
  }
  return null;
}

/** Frames a payload as a pkt-line. Used by fixtures and by test doubles. */
export function pktLine(payload: string): string {
  const length = payload.length + 4;
  return length.toString(16).padStart(4, "0") + payload;
}

export const FLUSH_PKT = "0000";
