# ADR-0003 — Authentication: local passwords + arbitrary OIDC

**Status:** accepted · **Date:** 2026-08-14

## Context

Login must be simple to stand up (a fresh install has to work with zero external dependencies) while allowing an operator to plug in **any** SSO/OIDC provider — not a hardcoded list of vendors.

## Decision

- **Local accounts**: username + password, scrypt-hashed (`node:crypto`, no native deps). First boot seeds `admin`/`admin` with `mustChangePassword: true`; the dashboard forces the change before anything else is reachable. Sessions are opaque ids + HMAC (key derived from the engine master key via HKDF), persisted server-side so logout and restarts behave.
- **SSO**: an admin registers any OIDC-compliant provider by issuer URL + client id/secret (`Settings → Access`). Discovery (`.well-known/openid-configuration`) is probed at add time so misconfiguration fails immediately. Login uses the authorization-code flow with PKCE (S256), nonce, and `jose`-verified id_token signatures against the provider's JWKS. Client secrets are envelope-encrypted like every other credential.
- First-time federated users are auto-provisioned as **Viewers**; admins promote them. Deactivation is engine-side, so a user disabled here stays disabled even if their IdP still vouches for them.

## Alternatives rejected

- NextAuth/Auth.js: couples auth to the web app, but the worker and MCP need the same session/identity model, and spec §9.1 forbids business logic in the Next layer.
- SAML: out of scope for the first slice; OIDC covers every provider we care about, and a SAML bridge can front OIDC later.
