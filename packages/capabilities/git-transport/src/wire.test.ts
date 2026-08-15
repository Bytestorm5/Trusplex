import { describe, expect, it } from "vitest";
import { ValidationError } from "@trusplex/kernel";
import {
  FLUSH_PKT,
  defaultBranchFrom,
  parseRefAdvertisement,
  pktLine,
  readPktLines,
  refAdvertisementUrl,
  shortRefName,
} from "./wire.js";

const OID_MAIN = "9f21c0b4e7a1d3c5b7e9f1a3c5d7e9f1a3c5d7e9";
const OID_TAG = "1122334455667788990011223344556677889900";
const OID_TAG_PEELED = "aabbccddeeff00112233445566778899aabbccdd";

/** A realistic smart-HTTP advertisement, banner and capability list included. */
const advertisement = [
  pktLine("# service=git-upload-pack\n"),
  FLUSH_PKT,
  pktLine(
    `${OID_MAIN} refs/heads/main\0multi_ack thin-pack symref=HEAD:refs/heads/main agent=git/2.45\n`,
  ),
  pktLine(`${OID_TAG} refs/tags/v1.0.0\n`),
  pktLine(`${OID_TAG_PEELED} refs/tags/v1.0.0^{}\n`),
  FLUSH_PKT,
].join("");

describe("git wire protocol — ref advertisement", () => {
  it("splits pkt-lines, counting the four-byte header in the length", () => {
    expect(readPktLines(pktLine("hello\n"))).toEqual(["hello\n"]);
    expect(readPktLines(FLUSH_PKT)).toEqual([]);
  });

  it("parses branches and tags, dropping the banner and capability list", () => {
    const refs = parseRefAdvertisement(advertisement);
    expect(refs).toHaveLength(2);
    const main = refs.find((ref) => ref.shortName === "main");
    expect(main).toMatchObject({
      name: "refs/heads/main",
      kind: "branch",
      oid: OID_MAIN,
      peeled: null,
    });
    const tag = refs.find((ref) => ref.shortName === "v1.0.0");
    expect(tag).toMatchObject({ kind: "tag", oid: OID_TAG, peeled: OID_TAG_PEELED });
  });

  it("reads the default branch from the HEAD symref", () => {
    expect(defaultBranchFrom(advertisement)).toBe("main");
    expect(defaultBranchFrom(pktLine(`${OID_MAIN} refs/heads/main\n`))).toBeNull();
  });

  it("treats an empty repository as zero refs, not as an error", () => {
    const empty = [
      pktLine("# service=git-upload-pack\n"),
      FLUSH_PKT,
      pktLine(
        `0000000000000000000000000000000000000000 capabilities^{}\0multi_ack agent=git/2.45\n`,
      ),
      FLUSH_PKT,
    ].join("");
    expect(parseRefAdvertisement(empty)).toEqual([]);
  });

  it("surfaces a server ERR line as a ValidationError", () => {
    const refused = pktLine("ERR repository not found\n");
    expect(() => parseRefAdvertisement(refused)).toThrow(ValidationError);
  });

  it("rejects a malformed length header rather than guessing", () => {
    expect(() => readPktLines("zzzz")).toThrow(ValidationError);
  });

  it("builds the advertisement URL and shortens ref names", () => {
    expect(refAdvertisementUrl("https://github.com/o/r.git")).toBe(
      "https://github.com/o/r.git/info/refs?service=git-upload-pack",
    );
    expect(refAdvertisementUrl("https://git.example.com/r/")).toBe(
      "https://git.example.com/r/info/refs?service=git-upload-pack",
    );
    expect(shortRefName("refs/heads/feature/x")).toBe("feature/x");
    expect(shortRefName("HEAD")).toBe("HEAD");
  });
});
