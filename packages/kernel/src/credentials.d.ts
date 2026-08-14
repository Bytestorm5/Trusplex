/**
 * Credentials are an interface, never an implementation (spec §5). The
 * engine decrypts and injects them per Provider Account; a connector never
 * persists them, never logs them, and never reads a secret store.
 */
/** A single opaque API token (Cloudflare API tokens, Porkbun API keys…). */
export interface ApiTokenCredentials {
    readonly kind: "api_token";
    readonly token: string;
}
/** A key/secret pair (AWS-style, Porkbun apikey+secretapikey…). */
export interface KeyPairCredentials {
    readonly kind: "key_pair";
    readonly keyId: string;
    readonly secret: string;
}
/** Legacy email + global key auth (Cloudflare's original scheme). */
export interface EmailKeyCredentials {
    readonly kind: "email_key";
    readonly email: string;
    readonly key: string;
}
/**
 * No credentials: in-house services (T4) authenticate with nothing, and the
 * registry cannot tell them apart from vendor connectors (spec §3) — so the
 * credential model must not either.
 */
export interface NoCredentials {
    readonly kind: "none";
}
export type Credentials = ApiTokenCredentials | KeyPairCredentials | EmailKeyCredentials | NoCredentials;
/**
 * Reference to an envelope-encrypted credential blob — one data key per
 * Provider Account, so revoking one account touches nothing else (spec §8.8).
 * The kernel defines the shape; the engine owns encryption.
 */
export interface CredentialRef {
    readonly credentialId: string;
}
//# sourceMappingURL=credentials.d.ts.map