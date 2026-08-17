/**
 * The real handshake: `node:tls` with SNI, `rejectUnauthorized: false` so
 * an expired or self-signed certificate is still OBSERVED (that is the
 * point of the watcher), with the chain verdict reported honestly through
 * `chainTrusted` / `trustError` instead of hiding behind a connection
 * error.
 */

import { connect } from "node:tls";
import { ProviderError } from "@trusplex/kernel";
import type { TlsProbe, TlsProbeAnswer } from "./probe.js";

/** `DNS:a.example.com, DNS:*.example.com, IP Address:203.0.113.9` → dns names. */
/** Node types distinguished-name fields as string | string[]; take the first. */
const nameOf = (value: string | string[] | undefined): string | null =>
  Array.isArray(value) ? (value[0] ?? null) : (value ?? null);

const parseAltNames = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith("DNS:"))
    .map((entry) => entry.slice("DNS:".length));

export const nodeTlsProbe: TlsProbe = {
  inspect(host, port, options): Promise<TlsProbeAnswer> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (error: Error): void => {
        if (settled) return;
        settled = true;
        socket.destroy();
        reject(error);
      };

      const socket = connect({
        host,
        port,
        servername: host,
        rejectUnauthorized: false,
        ...(options.signal ? { signal: options.signal } : {}),
      });

      socket.setTimeout(options.timeoutMs, () => {
        fail(
          new ProviderError(
            `TLS handshake with ${host}:${port} timed out after ${options.timeoutMs}ms`,
          ),
        );
      });
      socket.on("error", (error: Error) => {
        fail(
          new ProviderError(
            `TLS handshake with ${host}:${port} failed: ${error.message}`,
            { cause: error },
          ),
        );
      });

      socket.once("secureConnect", () => {
        const certificate = socket.getPeerCertificate(false);
        const chainTrusted = socket.authorized;
        const trustError = socket.authorizationError;
        socket.end();
        if (settled) return;
        settled = true;

        if (!certificate || !certificate.valid_to) {
          reject(
            new ProviderError(
              `${host}:${port} completed a handshake but presented no readable certificate`,
            ),
          );
          return;
        }
        resolve({
          subject: nameOf(certificate.subject?.CN),
          issuer: nameOf(certificate.issuer?.O) ?? nameOf(certificate.issuer?.CN),
          altNames: parseAltNames(certificate.subjectaltname),
          notBefore: new Date(certificate.valid_from).toISOString(),
          notAfter: new Date(certificate.valid_to).toISOString(),
          chainTrusted,
          trustError: chainTrusted ? null : String(trustError ?? "unknown"),
          raw: {
            subject: certificate.subject ?? null,
            issuer: certificate.issuer ?? null,
            subjectaltname: certificate.subjectaltname ?? null,
            valid_from: certificate.valid_from,
            valid_to: certificate.valid_to,
            fingerprint256: certificate.fingerprint256 ?? null,
            serialNumber: certificate.serialNumber ?? null,
          },
        });
      });
    });
  },
};
