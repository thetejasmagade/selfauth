---
"@selfauth/cli": minor
"selfauth": minor
"@selfauth/conformance": minor
---

The Express backend implements the token profile (`TOKEN_PROFILE.md`): with `authentication.tokens.enabled` and a private JWK in `SELFAUTH_TOKEN_SIGNING_KEY`, it issues short-lived JWT access tokens (`POST /auth/token`), rotates single-use refresh tokens (`/auth/token/refresh`, `/auth/token/revoke`), publishes its keys at `/auth/.well-known/jwks.json`, and accepts `Authorization: Bearer` on every route that needs a signed-in user. It passes all 29 `CT-JWT-*` cases on memory, PostgreSQL, MySQL, SQLite and MongoDB, and its conformance record now claims the `tokens` capability. Signing and verification use `node:crypto`, so no dependency is added. See the new "Access tokens (JWT)" reference page. The profile stays off unless you turn it on, and nothing changes for cookie sessions.

Every generated project gets a new migration, `20261210065756_selfauth_tokens` (Gin and Flask included, so later releases only add code): a nullable `kind` column on `auth_sessions` with the default `cookie`, the `token_reuse` revocation reason, and the `auth_refresh_tokens` table. It only adds things, so `selfauth db plan` reports it as safe; run `selfauth upgrade`, then apply it. MongoDB projects get the `auth_refresh_tokens` collection and its indexes from `npm run db:migrate`. Session lists now report each session's `kind`.

`@selfauth/conformance`: the runner executes cases that `require` a capability. It maps the token operations to HTTP, sends them (and steps with `bearer`) as a native client, adds the `jwt` and JWKS views and `query` on `rawRequest`, and implements `forgeToken` and `rotateSigningKey` through the driver's `tokenKeys()` and `rotateSigningKey()`. An empty `set-cookie` list no longer counts as a header. CT-JWT-006 now asserts at least one `csrf.rejected` event, because SEC-CSRF-005 rate-limits them per address.
