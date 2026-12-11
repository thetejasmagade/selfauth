---
title: Access tokens (JWT)
description: Turn on SelfAuth's token profile for mobile apps, desktop apps, command-line tools and other services, sign tokens with your own key, refresh them, and verify them in TypeScript, Go and Python.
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

### In a new project

Answer yes when `selfauth init` asks "Will mobile apps or other services call this API?", or pass `--tokens`:

```bash
npx selfauth init my-api --database postgresql --tokens -y
```

That writes the configuration below, with your project name as the audience, and a placeholder for the key in `.env.example`. Then create the key (step 1), and before production set `issuer` to your API's `https://` address. `selfauth add --tokens` does the same for an existing Express or Fastify project.

### In an existing SelfAuth project

The token code and its database table are part of every generated project. In a project generated before they existed, [`selfauth upgrade`](./cli/upgrade) brings them in and `selfauth db migrate` creates the table. Then create a key and add the configuration:

### 1. Create a signing key

The key is a private JSON Web Key. [`selfauth keys generate`](./cli/keys) prints a new one for the default algorithm, `ES256`, as a line for `.env`, and writes nothing else:

```bash
npx selfauth keys generate >> .env
```

```bash
SELFAUTH_TOKEN_SIGNING_KEY='{"kty":"EC","x":"…","y":"…","crv":"P-256","d":"…"}'
```

In a full-stack project the file is `server/.env`. Put the same value in your production secrets. Gin doesn't read `.env`: export the variable in your shell instead, as for [its other variables](./environment).

It's a secret like a password: never commit it or put it in the configuration file. The server refuses to start when the profile is on and the key is missing, isn't a private key, doesn't match the algorithm, or is weaker than P-256, Ed25519 or 2048-bit RSA. For another algorithm, pass `--algorithm EdDSA` or `--algorithm RS256`. `npx selfauth doctor` checks the key the same way.

### 2. Configure it

In `selfauth.config.json` (`src/config/selfauth.config.ts` for Express, Fastify and Next.js), under `authentication`:

```json
"tokens": {
  "enabled": true,
  "issuer": "https://api.example.com",
  "audience": "example-mobile"
}
```

`issuer` is the `iss` claim (usually your API's URL) and `audience` the `aud` claim (a name for the clients). Both are required. The other keys (lifetime, clock skew, optional claims, browser origins) are in the [configuration reference](./config-file#access-tokens).

### 3. Sign in from your client

```bash
curl -s http://localhost:3000/auth/token -H 'Content-Type: application/json' \
  -d '{"email":"ada@example.com","password":"correct horse battery staple"}'
```

```json
{
  "tokenType": "Bearer",
  "accessToken": "eyJhbGciOiJFUzI1NiIs…",
  "expiresIn": 300,
  "refreshToken": "sart_q2H…",
  "user": { "id": "…", "email": "ada@example.com", "roles": ["user"], "permissions": [] }
}
```

Store the refresh token in the platform's secure storage (Keychain, Android Keystore, the OS credential store), not in plain files. The [HTTP API](./http#access-tokens) lists the four routes and their errors.

::: tip Browsers
Token login refuses requests that come from a browser (an `Origin` header, or `Sec-Fetch-Site` other than `none`) with `403 CSRF_FAILED`. Refresh tokens in browser storage can be stolen by any script on the page, which is what the cookie avoids. If a browser client really needs tokens, list its origin in `tokens.allowedBrowserOrigins`; that also allows it to send the `Authorization` header across origins.
:::

## Rotate the key

Create a new key with `npx selfauth keys generate`, set it as `SELFAUTH_TOKEN_SIGNING_KEY`, and move the old one to `SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS`. New tokens are signed with the new key; tokens signed with the old one still verify, and both keys are published at `GET /auth/.well-known/jwks.json`. Remove the previous key once its last tokens have expired: wait at least `accessTokenTtlSeconds` plus five minutes, the time other services may cache the JWKS.

## Verify tokens in another service

Another service can check an access token without calling your API, using the public keys at `GET /auth/.well-known/jwks.json`. [Verify tokens in another service](./verify-tokens) has tested code for TypeScript, Go and Python, and explains what such a service can't know: a token stays valid there for up to `accessTokenTtlSeconds` after its session ends.

## In the guides

Each backend guide has a chapter that walks through the whole flow with `curl` and shows a client that keeps the refresh token safe: [Express](/express/tokens), [Fastify](/fastify/tokens), [Next.js](/next/tokens), [Gin](/gin/tokens), [Flask](/flask/tokens).
