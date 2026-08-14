/**
 * ULID generation (Crockford base32, 48-bit time + 80-bit randomness).
 * Account, project, and change ids are ULIDs so they sort by creation time
 * and never collide across processes.
 */

import { randomBytes } from "node:crypto";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function ulid(now: number = Date.now()): string {
  let time = now;
  const timeChars = new Array<string>(10);
  for (let i = 9; i >= 0; i -= 1) {
    timeChars[i] = ALPHABET[time % 32]!;
    time = Math.floor(time / 32);
  }
  const random = randomBytes(16);
  let randomPart = "";
  for (let i = 0; i < 16; i += 1) {
    randomPart += ALPHABET[random[i]! % 32]!;
  }
  return timeChars.join("") + randomPart;
}
