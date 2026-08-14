/**
 * Envelope-encrypted credentials: one data key per Provider Account,
 * wrapped by the master key, so revoking or rotating one account touches
 * nothing else (spec §8.8). Connectors receive decrypted credentials in
 * their InstanceContext and never see this module.
 */

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";
import type { Credentials } from "@trusplex/kernel";
import type { StateStore } from "./store/state-store.js";
import { ulid } from "./store/ulid.js";

const ALG = "aes-256-gcm";
const TABLE = "credentials";

interface CredentialRow {
  credentialId: string;
  /** Data key wrapped by the master key. */
  wrappedKey: string;
  wrapIv: string;
  wrapTag: string;
  /** Credentials JSON encrypted by the data key. */
  ciphertext: string;
  iv: string;
  tag: string;
  createdAt: string;
}

function encrypt(key: Buffer, plaintext: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALG, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return { iv, tag: cipher.getAuthTag(), ciphertext };
}

function decrypt(key: Buffer, iv: Buffer, tag: Buffer, ciphertext: Buffer): Buffer {
  const decipher = createDecipheriv(ALG, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export class CredentialVault {
  private readonly store: StateStore;
  private readonly masterKey: Buffer;

  constructor(store: StateStore, masterKey: Buffer) {
    if (masterKey.length !== 32) {
      throw new Error("master key must be 32 bytes");
    }
    this.store = store;
    this.masterKey = masterKey;
  }

  async put(credentials: Credentials): Promise<string> {
    const dataKey = randomBytes(32);
    const wrapped = encrypt(this.masterKey, dataKey);
    const sealed = encrypt(dataKey, Buffer.from(JSON.stringify(credentials)));
    const row: CredentialRow = {
      credentialId: `cred_${ulid()}`,
      wrappedKey: wrapped.ciphertext.toString("base64"),
      wrapIv: wrapped.iv.toString("base64"),
      wrapTag: wrapped.tag.toString("base64"),
      ciphertext: sealed.ciphertext.toString("base64"),
      iv: sealed.iv.toString("base64"),
      tag: sealed.tag.toString("base64"),
      createdAt: new Date().toISOString(),
    };
    await this.store.update<CredentialRow>(TABLE, (rows) => ({
      rows: [...rows, row],
    }));
    return row.credentialId;
  }

  reveal(credentialId: string): Credentials {
    const row = this.store
      .read<CredentialRow>(TABLE)
      .find((r) => r.credentialId === credentialId);
    if (!row) {
      throw new Error(`No credential ${credentialId}`);
    }
    const dataKey = decrypt(
      this.masterKey,
      Buffer.from(row.wrapIv, "base64"),
      Buffer.from(row.wrapTag, "base64"),
      Buffer.from(row.wrappedKey, "base64"),
    );
    const plaintext = decrypt(
      dataKey,
      Buffer.from(row.iv, "base64"),
      Buffer.from(row.tag, "base64"),
      Buffer.from(row.ciphertext, "base64"),
    );
    return JSON.parse(plaintext.toString("utf8")) as Credentials;
  }

  async destroy(credentialId: string): Promise<void> {
    await this.store.update<CredentialRow>(TABLE, (rows) => ({
      rows: rows.filter((r) => r.credentialId !== credentialId),
    }));
  }
}
