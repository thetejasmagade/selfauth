---
title: Access tokens (JWT)
description: Reference for SelfAuth's token profile. The settings, the access token's claims, how refresh tokens work, the rule for browsers, the signing key and how to rotate it.
keywords: [JWT, access token, refresh token, bearer token, JWKS, ES256, mobile app, token profile, SELFAUTH_TOKEN_SIGNING_KEY, selfauth init --tokens, selfauth keys generate]
---

# Access tokens (JWT)

Browsers use the session cookie, and the generated frontends never change that. Clients that aren't browsers (a mobile app, a desktop app, a command-line tool) can't hold an `HttpOnly` cookie well, and other services sometimes need to know who a user is without calling you. For those, SelfAuth has an optional **token profile**: short-lived JWT access tokens plus single-use refresh tokens. The rules are in [TOKEN_PROFILE.md](https://github.com/thetejasmagade/selfauth/blob/main/packages/spec/specs/TOKEN_PROFILE.md) and the reasoning in [ADR 0030](https://github.com/thetejasmagade/selfauth/blob/main/docs/adr/0030-jwt-access-token-profile.md).

::: tip Every backend
Express, Fastify, Next.js, Gin and Flask implement the token profile and pass its conformance cases on every database. The code is in every generated project; the profile stays off until you turn it on.
:::

## How it works

1. The app signs in with `POST /auth/token` and gets an **access token** (a JWT that lasts 5 minutes by default) and a **refresh token** (an opaque `sart_…` value).
2. It sends the access token on each request as `Authorization: Bearer <accessToken>`. Every route that needs a signed-in user accepts it, including your own protected routes. No CSRF header is needed.
3. Before the access token expires, the app calls `POST /auth/token/refresh` with the refresh token. It gets a new pair; the old refresh token is used up. Presenting a used refresh token again revokes the whole session, because it means the token was copied.
4. To sign out, the app calls `POST /auth/token/revoke` with its refresh token.

Each token login creates a session, like a cookie login does. It appears in `GET /auth/sessions` with `kind: "token"`, and logout-everywhere, password resets, suspension and deletion end it at once.

## Turn it on

Setup is a how-to in each guide, with `curl` and a client that keeps the refresh token safe: [Express](/express/tokens), [Fastify](/fastify/tokens), [Next.js](/next/tokens), [Gin](/gin/tokens), [Flask](/flask/tokens). In short:

| Step | How |
| --- | --- |
| New project | `selfauth init --tokens`, or answer yes to "Will mobile apps or other services call this API?" |
| Existing Express or Fastify project | `selfauth add --tokens` |
| Project generated before tokens existed | [`selfauth upgrade`](./cli/upgrade), then `selfauth db migrate` for the refresh-token table |
| Configuration | `authentication.tokens` with `enabled`, `issuer` and `audience` (see [Settings](#settings)) |
| Key | [`selfauth keys generate`](./cli/keys) prints `SELFAUTH_TOKEN_SIGNING_KEY` for `.env` |

## Settings

Under `authentication.tokens` in the [configuration file](./config-file#access-tokens):

| Key | Default | Meaning |
| --- | --- | --- |
| `enabled` | `false` | Turns on the token routes. Leaving the block out is the same as `false` |
| `algorithm` | `ES256` | `ES256`, `EdDSA` or `RS256`. The key must match |
| `issuer` | none | The `iss` claim, usually your API's URL. Required when enabled, and `https://` in production |
| `audience` | none | The `aud` claim, a name for the clients. Required when enabled |
| `accessTokenTtlSeconds` | `300` | How long an access token lasts, 60 to 900 |
| `clockSkewSeconds` | `30` | Leeway for clocks that disagree, 0 to 120 |
| `claims.email`, `claims.roles` | `false` | Put the email, or a snapshot of roles and permissions, in the token, for other services |
| `allowedBrowserOrigins` | `[]` | Browser origins allowed to use the token routes |

Refreshing has its own per-address limit, `rateLimit.tokenRefresh`, 60 requests per 60 seconds by default.

## The access token

A JWT signed with the configured algorithm. Its header has exactly `alg`, `kid` and `typ: "at+jwt"`, where `kid` is the [RFC 7638](https://www.rfc-editor.org/rfc/rfc7638) thumbprint of the public key. The payload of a token with the default settings:

| Claim | Value |
| --- | --- |
| `iss` | `tokens.issuer` |
| `aud` | `tokens.audience` |
| `sub` | The user's id |
| `sid` | The session's id |
| `iat`, `exp` | Issued and expiry times. `exp − iat` is `accessTokenTtlSeconds` |
| `jti` | A random id for this token |

With `claims.email`, the payload adds `email`. With `claims.roles`, it adds `roles` and `permissions` as they were when the token was issued. Your API never uses those claims: on each request it looks up the session named by `sid` and reads the user's current roles, so a revoked session or a removed role takes effect at once. Other services that check tokens by signature alone see changes only when the token expires.

Clients send the token as `Authorization: Bearer <accessToken>`. A request with that header is judged by it alone and needs no CSRF header. An access token in a cookie or a URL is ignored.

## The refresh token

An opaque value that starts with `sart_`. The server stores only its SHA-256 hash.

- It works once. `POST /auth/token/refresh` returns a new access token and a new refresh token, and uses up the old one.
- Using a refresh token a second time ends its session, and with it every token of that session. The server records the security event `auth.token.reuse_detected`.
- Every refresh failure answers `401 UNAUTHENTICATED`, the same for every cause.
- `POST /auth/token/revoke` ends the session and answers `204` whatever you send.
- A refresh token isn't accepted as a session cookie, and a cookie isn't accepted as a refresh token.

The [HTTP API](./http#access-tokens) lists the routes, and [Error codes](./errors#with-access-tokens) what each one answers.

## Browsers

Token sign-in refuses requests that come from a browser (an `Origin` header, or `Sec-Fetch-Site` other than `none`) with `403 CSRF_FAILED`. Any script on a page can read tokens kept in browser storage, and the `HttpOnly` cookie prevents that. If a browser client needs tokens all the same, list its origin in `tokens.allowedBrowserOrigins`. That also allows it to send the `Authorization` header across origins.

## Keys

The signing key is a private JSON Web Key in `SELFAUTH_TOKEN_SIGNING_KEY`, never in the configuration file or the code. With the profile on, the server refuses to start when the key is missing, isn't a private key, doesn't match `tokens.algorithm`, or is weaker than P-256, Ed25519 or 2048-bit RSA:

```text
SELFAUTH_TOKEN_SIGNING_KEY is required when authentication.tokens.enabled is true (JWT-KEY-002)
SELFAUTH_TOKEN_SIGNING_KEY must be an EC key on curve P-256 for ES256 (JWT-KEY-002)
```

`npx selfauth doctor` makes the same checks. `GET /auth/.well-known/jwks.json` publishes the public key, and the previous one during a rotation, with `Cache-Control: public, max-age=300`.

### Rotate the key

1. Create a new key with `npx selfauth keys generate`.
2. Set it as `SELFAUTH_TOKEN_SIGNING_KEY`, and move the old value to `SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS`.
3. Restart. New tokens are signed with the new key, and tokens signed with the old one still verify.
4. Remove the previous key once its last tokens have expired: after at least `accessTokenTtlSeconds` plus five minutes, the time other services may cache the JWKS.

## Verify tokens in another service

Another service can check an access token without calling your API, using the public keys at `GET /auth/.well-known/jwks.json`. [Verify tokens in another service](./verify-tokens) has tested code for TypeScript, Go and Python, and explains what such a service can't know.
