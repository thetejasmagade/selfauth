# Token profile specification (JWT access tokens)

- **specVersion:** 0.1 (draft — open for review)
- **Normative language:** RFC 2119 / RFC 8174. Requirement format: ADR 0007.
- **Decision record:** ADR 0030 (`docs/adr/0030-jwt-access-token-profile.md`)
- **Related:** [AUTHENTICATION_SPEC](AUTHENTICATION_SPEC.md) (sessions, §6) ·
  [SECURITY_REQUIREMENTS](SECURITY_REQUIREMENTS.md) · [DATA_MODEL](DATA_MODEL.md) ·
  [CONFIGURATION_SPEC](CONFIGURATION_SPEC.md) · [ERRORS](ERRORS.md) ·
  [CONFORMANCE](CONFORMANCE.md)

This document defines an optional capability: authentication with short-lived JWT access tokens
and rotating opaque refresh tokens, for clients that are not browsers (native and desktop apps,
command-line tools) and for other services that need to know who the user is. It extends the core;
it does not replace cookie sessions, which stay the default and the only strategy the generated
frontends use (ADR 0008).

An adapter that implements this profile declares the `tokens` capability in its conformance
record. Adapters that don't are unaffected by this document.

## 1. Terms

| Term | Meaning |
| --- | --- |
| **Token profile** | This capability. Off unless `authentication.tokens.enabled` is `true`. |
| **Token session** | A core session (AUTHENTICATION_SPEC §6) with `kind = token`, created by a token login. |
| **Cookie session** | A core session with `kind = cookie`. Every session created by `login`. |
| **Access token** | A signed JWT (RFC 7519) of type `at+jwt` (RFC 9068) that names a user and a token session. Short-lived. |
| **Refresh token** | An opaque, high-entropy value that the client exchanges for a new access token. Only its hash is stored. Single-use. |
| **Issuer** | The SelfAuth application that issued a token. |
| **External verifier** | Any other service that checks an access token with the issuer's public keys and does not look up the session. |
| **Signing key** | The private key the issuer signs with. A **previous key** is no longer used for signing, but tokens it signed are still accepted. |

## 2. Scope

- **[JWT-SCOPE-001]** (MUST) The token profile MUST be disabled by default. When it is disabled,
  every route in §10 MUST answer `NOT_FOUND`, and a bearer token on any request MUST be ignored:
  the request is evaluated as if it had no `Authorization` header.
- **[JWT-SCOPE-002]** (MUST NOT) Enabling the token profile MUST NOT change how cookie sessions,
  the generated frontends or any existing operation behave for requests without a bearer token.
- **[JWT-SCOPE-003]** (MUST NOT) The issuer MUST NOT issue tokens to third-party clients. There is
  no client registration, consent, scope or ID token; the token endpoint is for the project's own
  clients. Projects that need OAuth 2.0 or OpenID Connect use a dedicated server.

## 3. Token login — `tokenLogin(email, password)`

- **[JWT-LOGIN-001]** (MUST) Token login MUST apply every login rule in AUTHENTICATION_SPEC §4
  unchanged: lookup by normalized email, identical `INVALID_CREDENTIALS` for unknown users and
  wrong passwords, account state revealed only after the password is verified, hash upgrades, and
  the `auth.login.succeeded` / `auth.login.failed` events, with `metadata.transport = "token"`.
- **[JWT-LOGIN-002]** (MUST) Token login and cookie login MUST share the same rate-limit counters,
  per account and per address, so that switching transports gives an attacker no extra attempts.
- **[JWT-LOGIN-003]** (MUST) On success, token login MUST create a new session with
  `kind = token` and return an access token (§4), a refresh token (§6), the access token's lifetime
  in seconds, and the user as `getCurrentUser` returns it.
- **[JWT-LOGIN-004]** (MUST NOT) Token login MUST NOT set a cookie, and its response MUST carry
  `Cache-Control: no-store`.
- **[JWT-LOGIN-005]** (MUST) A token-login request that carries an `Origin` header, or a
  `Sec-Fetch-Site` header other than `none`, MUST be rejected with `CSRF_FAILED` and a
  `csrf.rejected` event, unless the origin is listed in
  `authentication.tokens.allowedBrowserOrigins`. Native clients don't send these headers and
  browsers do, so refresh tokens stay out of browser storage unless the project opts in.

## 4. Access tokens

### 4.1 Format

- **[JWT-AT-001]** (MUST) An access token MUST be a JWS in compact serialization, signed with the
  configured algorithm, which MUST be one of `ES256`, `EdDSA` (Ed25519) or `RS256`.
- **[JWT-AT-002]** (MUST) The protected header MUST contain exactly `alg`, `kid` and
  `typ: "at+jwt"`. `kid` MUST be the RFC 7638 thumbprint of the signing key's public JWK.
- **[JWT-AT-003]** (MUST) The payload MUST contain `iss` (the configured issuer), `aud` (the
  configured audience), `sub` (the user ID), `sid` (the session ID, DATA_MODEL `Session.id`),
  `iat`, `exp` and `jti` (at least 128 bits from a CSPRNG).
- **[JWT-AT-004]** (MUST) `exp − iat` MUST equal `authentication.tokens.accessTokenTtlSeconds`,
  which is between 60 and 900 seconds.
- **[JWT-AT-005]** (MUST NOT) The payload MUST NOT contain the email address, roles or permissions
  unless the project enables `claims.email` or `claims.roles`. It MUST NOT contain credentials,
  token hashes, the refresh token or any secret.
- **[JWT-AT-006]** (MUST) When `claims.roles` is enabled, the payload MUST carry `roles` and
  `permissions` as arrays computed at issue time. They are a snapshot for external verifiers only
  (§5.3).

### 4.2 Transport

- **[JWT-AT-007]** (MUST) The issuer MUST accept access tokens only from the `Authorization`
  header with the `Bearer` scheme (RFC 6750 §2.1), never from a query string, form body or cookie.
- **[JWT-AT-008]** (MUST) A request that carries an `Authorization` header MUST be authenticated
  by that header alone. If the bearer token is invalid the request is unauthenticated; the issuer
  MUST NOT fall back to a session cookie on the same request.

## 5. Verifying access tokens

### 5.1 By the issuer

- **[JWT-VERIFY-001]** (MUST) The issuer MUST verify in this order and stop at the first failure:
  the token is at most 8 KiB and well formed; `typ` is `at+jwt`; `kid` names the signing key or the
  previous key; `alg` equals that key's algorithm (the header never selects the algorithm); the
  signature is valid; `iss` and `aud` match the configuration; `exp` is in the future and `iat` is
  not in the future, each allowing the configured clock skew.
- **[JWT-VERIFY-002]** (MUST) Tokens with `alg: none`, any `HS*` algorithm, an embedded or remote
  key (`jwk`, `jku`, `x5u` or `x5c` headers) or a `crit` header MUST be rejected.
- **[JWT-VERIFY-003]** (MUST) After the signature and claims check, the issuer MUST load the
  session named by `sid` and accept the token only if that session is valid under AUTHN-SESS-003,
  has `kind = token`, and belongs to `sub`. This keeps AUTHN-SESS-006 (immediate revocation) true
  for the issuer's own API.
- **[JWT-VERIFY-004]** (MUST) Every verification failure MUST produce `UNAUTHENTICATED` on
  protected operations, identical for all causes (AUTHN-SESS-005), and SHOULD carry
  `WWW-Authenticate: Bearer error="invalid_token"`.
- **[JWT-VERIFY-005]** (MUST) The issuer MUST compute roles and permissions from the store for
  every authorization decision (AUTHORIZATION_SPEC), never from the token's `roles` or
  `permissions` claims.
- **[JWT-VERIFY-006]** (MAY) Using a valid access token MAY extend the session's idle expiry under
  the same rules as a cookie (AUTHN-SESS-004, AUTHN-SESS-007).

### 5.2 Bearer requests and CSRF

- **[JWT-CSRF-001]** (MUST) A request authenticated by a bearer token carries no ambient
  credential, so it MUST be accepted without the CSRF header or token of SEC-CSRF-004. Every
  request that is not authenticated by a bearer token MUST keep the CSRF checks unchanged.
- **[JWT-CSRF-002]** (MUST) CORS MUST allow the `Authorization` request header only for origins in
  `authentication.tokens.allowedBrowserOrigins` (SEC-CORS-001 still applies).

### 5.3 By external verifiers

The issuer can't control what other services do. These requirements are met by the documentation
and examples SelfAuth ships.

- **[JWT-EXT-001]** (MUST) The documentation MUST show external verification in TypeScript, Go and
  Python with a maintained library, using the JWKS (§8), pinning the algorithm, and checking `typ`,
  `iss`, `aud` and `exp`.
- **[JWT-EXT-002]** (MUST) The documentation MUST state that an access token of a revoked session
  stays valid for external verifiers until it expires, at most `accessTokenTtlSeconds`, and that
  role and permission claims can be that stale too. Operations where the delay matters should ask
  the issuer instead, for example `GET /auth/me` with the same token.

## 6. Refresh tokens

- **[JWT-REFRESH-001]** (MUST) Refresh tokens MUST be generated per [SEC-TOKEN-001] (CSPRNG,
  at least 256 bits), carry the visible prefix `sart_`, and be stored only as a SHA-256 hash
  ([SEC-TOKEN-002]).
- **[JWT-REFRESH-002]** (MUST) `refresh(refreshToken)` MUST succeed only if the token exists, has
  not been used, and its session is valid under AUTHN-SESS-003 with `kind = token`. On success it
  MUST mark the token used and return a new refresh token for the same session and a new access
  token. It MAY extend the session's idle expiry, never past its absolute expiry.
- **[JWT-REFRESH-003]** (MUST) Concurrent refreshes with the same token MUST result in exactly one
  success: marking the token used and issuing its successor MUST be atomic.
- **[JWT-REFRESH-004]** (MUST) Presenting a refresh token that was already used MUST revoke its
  session (`revokedReason = token_reuse`), which invalidates every token of that session, and MUST
  record an `auth.token.reuse_detected` event. The response is the same as for any other failure.
- **[JWT-REFRESH-005]** (MUST) Every refresh failure MUST return `UNAUTHENTICATED`, identical for
  all causes: unknown, used, expired session, revoked session, user no longer active.
- **[JWT-REFRESH-006]** (MUST) `revoke(refreshToken)` MUST revoke the token's session and MUST
  answer the same way whether the token was valid, already used, unknown or malformed.
- **[JWT-REFRESH-007]** (MUST NOT) A refresh token MUST NOT be accepted as a session cookie, and a
  cookie session token MUST NOT be accepted as a refresh token. Cookie authentication MUST accept
  only `kind = cookie` sessions.
- **[JWT-REFRESH-008]** (MUST) Refresh requests MUST be rate limited per address
  (`authentication.rateLimit.tokenRefresh`).

## 7. Interaction with existing operations

- **[JWT-OPS-001]** (MUST) Every operation that requires a session MUST accept a valid access token
  in place of a cookie: `getCurrentUser`, `logout`, `logoutAll`, `listSessions`, `revokeSession`,
  `changePassword`, `deleteAccount`, the administration operations, and the project's own
  protected routes.
- **[JWT-OPS-002]** (MUST) `logout` with a bearer token MUST revoke that token's session and MUST
  NOT send a cookie-clearing header.
- **[JWT-OPS-003]** (MUST) `changePassword` with a bearer token MUST keep the current session,
  revoke every other session of the user (AUTHN-PWCHG-003), mark the current refresh token used,
  and return a new access token and refresh token.
- **[JWT-OPS-004]** (MUST) `logoutAll`, `resetPassword`, account state changes and account deletion
  MUST revoke token sessions exactly as they revoke cookie sessions.
- **[JWT-OPS-005]** (MUST) `listSessions` MUST include token sessions and report each session's
  `kind`.
- **[JWT-OPS-006]** (MUST) Recent-authentication checks (`REAUTHENTICATION_REQUIRED`) MUST use a
  token session's `reauthenticatedAt` the same way as a cookie session's.

## 8. Keys

- **[JWT-KEY-001]** (MUST) The signing key MUST come from the environment
  (`SELFAUTH_TOKEN_SIGNING_KEY`, a private JWK), never from the configuration file or source code
  ([SEC-SECRET-001]).
- **[JWT-KEY-002]** (MUST) With the profile enabled, the application MUST refuse to start when the
  key is missing, can't be parsed, is not a private key, doesn't match the configured algorithm, or
  is weaker than the minimum: P-256 for `ES256`, Ed25519 for `EdDSA`, 2048-bit RSA for `RS256`.
- **[JWT-KEY-003]** (MUST) `SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS`, when set, MUST be used for
  verification only. New tokens MUST always be signed with the current key ([SEC-SECRET-004]).
- **[JWT-KEY-004]** (MUST) `GET {basePath}/.well-known/jwks.json` MUST publish the public JWK of the
  current key and of the previous key, each with `kid`, `alg` and `use: "sig"`, and MUST NOT
  include private parameters (`d`, `p`, `q`, `dp`, `dq`, `qi`). It SHOULD send
  `Cache-Control: public, max-age=300`.
- **[JWT-KEY-005]** (MUST NOT) Keys, refresh tokens, access tokens and token hashes MUST NOT appear
  in logs, error responses or security events ([SEC-LOG-001], [SEC-AUDIT-003]).

## 9. Data model

See [DATA_MODEL](DATA_MODEL.md): `Session.kind` (`cookie` | `token`), the `token_reuse` revocation
reason, and the `RefreshToken` entity. For a token session, `Session.tokenHash` holds the hash of a
random value that is never given out, so a token session can never be presented as a cookie.

## 10. HTTP binding (non-normative)

| Operation | Method & path | Success |
| --- | --- | --- |
| tokenLogin | `POST /auth/token` `{email, password}` | `200 {tokenType:"Bearer", accessToken, expiresIn, refreshToken, user}` |
| refresh | `POST /auth/token/refresh` `{refreshToken}` | `200 {tokenType:"Bearer", accessToken, expiresIn, refreshToken}` |
| revokeToken | `POST /auth/token/revoke` `{refreshToken}` | `204` |
| jwks | `GET /auth/.well-known/jwks.json` | `200 {keys:[…]}` |
| changePassword (bearer) | `POST /auth/password/change` | `200 {status:"changed", tokenType, accessToken, expiresIn, refreshToken}` |

All other routes keep their paths and accept `Authorization: Bearer <accessToken>` in place of the
cookie. Token responses carry `Cache-Control: no-store`.

## 11. Configuration, errors and events

Configuration keys (`authentication.tokens.*`, `authentication.rateLimit.tokenRefresh`) and the two
environment variables are listed in [CONFIGURATION_SPEC](CONFIGURATION_SPEC.md). Token sessions
use `authentication.sessions.idleTimeoutMinutes` and `absoluteTimeoutMinutes`.

There are no new error codes. `UNAUTHENTICATED` covers every access-token and refresh failure,
`CSRF_FAILED` covers a browser origin that isn't allowed, and `NOT_FOUND` covers the profile
being off. SEC-AUDIT-001 lists the new `auth.token.reuse_detected` event; token login reuses the
login events and `revoke` reuses `auth.logout`.

## 12. Threat model additions

| Threat / abuse case | Mitigation (requirements) |
| --- | --- |
| `alg: none`, algorithm confusion (a public key used as an HMAC secret) | JWT-VERIFY-001, JWT-VERIFY-002, JWT-AT-001 |
| Attacker-supplied key (`jwk`, `jku`, `x5u` headers) or `kid` injection | JWT-VERIFY-001, JWT-VERIFY-002 |
| Token accepted by the wrong service, or another JWT type accepted as an access token | JWT-VERIFY-001 (`aud`, `typ`), JWT-EXT-001 |
| Stolen access token used after logout or password reset | JWT-VERIFY-003 (issuer: immediate); JWT-AT-004, JWT-EXT-002 (external verifiers: bounded) |
| Stolen refresh token | JWT-REFRESH-002, JWT-REFRESH-004 |
| Refresh race that forks a session | JWT-REFRESH-003 |
| Refresh tokens kept in browser storage, then stolen through XSS | JWT-LOGIN-005, JWT-CSRF-002 |
| CSRF through a bearer request | JWT-AT-007, JWT-AT-008, JWT-CSRF-002 |
| Signing key leaked through configuration, logs or commits | JWT-KEY-001, JWT-KEY-005, SEC-SECRET-002 |
| Token leaked through URLs and logs | JWT-AT-007, JWT-KEY-005 |
| Personal data in tokens | JWT-AT-005 |
| Denial of service with oversized tokens | JWT-VERIFY-001 |

## 13. Conformance

The cases are in `conformance/cases/tokens.json` (`CT-JWT-*`). Each is marked
`"requires": ["tokens"]`, so it runs only for adapters that claim the capability. The operations
the harness adds for them are listed in [CONFORMANCE](CONFORMANCE.md). Requirements proven by other
means are in `conformance/verification.json`, gated the same way.

## 14. Out of scope

OAuth 2.0 and OpenID Connect (authorization code flow, client registration, scopes, ID tokens,
discovery); token introspection (RFC 7662); proof-of-possession tokens (DPoP, mutual TLS);
encrypted tokens (JWE); long-lived personal access tokens (see
[OPTIONAL_CAPABILITIES](OPTIONAL_CAPABILITIES.md)); access tokens in the generated browser
frontends.
