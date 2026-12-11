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

Another service can check an access token without calling you, using your public keys from `GET /auth/.well-known/jwks.json`. Whatever the language, always:

- pin the algorithm to the one you configured, never take it from the token;
- check that the header's `typ` is `at+jwt`, so no other kind of JWT passes;
- check `iss` and `aud` against your configuration, and `exp`, with a small leeway for clock skew.

The token's claims are `iss`, `aud`, `sub` (the user ID), `sid` (the session ID), `iat`, `exp` and `jti`. The email address, roles and permissions are only there when you turn on `tokens.claims.email` or `tokens.claims.roles`.

::: code-group

```ts [TypeScript (jose)]
import { createRemoteJWKSet, jwtVerify } from "jose";

const jwks = createRemoteJWKSet(new URL("https://api.example.com/auth/.well-known/jwks.json"));

export async function verifyAccessToken(token: string) {
  const { payload } = await jwtVerify(token, jwks, {
    algorithms: ["ES256"], // pinned
    typ: "at+jwt",
    issuer: "https://api.example.com",
    audience: "example-mobile",
    clockTolerance: 30,
    requiredClaims: ["exp", "sub", "sid"],
  });
  return payload; // payload.sub is the user ID
}
```

```go [Go (go-jose)]
package tokens

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/go-jose/go-jose/v4"
	"github.com/go-jose/go-jose/v4/jwt"
)

// FetchKeys downloads the issuer's public keys. Cache the result for a few minutes.
func FetchKeys(url string) (jose.JSONWebKeySet, error) {
	var keys jose.JSONWebKeySet
	res, err := http.Get(url) // https://api.example.com/auth/.well-known/jwks.json
	if err != nil {
		return keys, err
	}
	defer res.Body.Close()
	return keys, json.NewDecoder(res.Body).Decode(&keys)
}

func VerifyAccessToken(raw string, keys jose.JSONWebKeySet) (*jwt.Claims, error) {
	tok, err := jwt.ParseSigned(raw, []jose.SignatureAlgorithm{jose.ES256}) // pinned
	if err != nil {
		return nil, err
	}
	header := tok.Headers[0]
	if typ, _ := header.ExtraHeaders[jose.HeaderType].(string); typ != "at+jwt" {
		return nil, errors.New("not an access token")
	}
	matches := keys.Key(header.KeyID)
	if len(matches) == 0 {
		return nil, errors.New("unknown signing key")
	}
	var claims jwt.Claims
	if err := tok.Claims(matches[0].Key, &claims); err != nil {
		return nil, err
	}
	if claims.Expiry == nil {
		return nil, errors.New("token has no expiry")
	}
	err = claims.ValidateWithLeeway(jwt.Expected{
		Issuer:      "https://api.example.com",
		AnyAudience: jwt.Audience{"example-mobile"},
		Time:        time.Now(),
	}, 30*time.Second)
	if err != nil {
		return nil, err
	}
	return &claims, nil // claims.Subject is the user ID
}
```

```python [Python (PyJWT)]
# pip install "PyJWT[crypto]"
import jwt

jwks = jwt.PyJWKClient("https://api.example.com/auth/.well-known/jwks.json")


def verify_access_token(token: str) -> dict:
    if jwt.get_unverified_header(token).get("typ") != "at+jwt":
        raise jwt.InvalidTokenError("not an access token")
    key = jwks.get_signing_key_from_jwt(token)
    return jwt.decode(
        token,
        key.key,
        algorithms=["ES256"],  # pinned
        issuer="https://api.example.com",
        audience="example-mobile",
        leeway=30,
        options={"require": ["exp", "iat", "iss", "aud", "sub"]},
    )  # ["sub"] is the user ID
```

:::

### What another service can't know

Your own API checks the session behind every token on every request, so a signed-out, reset or suspended user is locked out at once. **Another service that only checks the signature can't see that.** It keeps accepting an access token from a revoked session until the token expires, at most `accessTokenTtlSeconds` (5 minutes by default). Role and permission claims, if you turn them on, can be just as old: they are a snapshot from when the token was issued.

When that delay matters (deleting data, moving money, changing permissions), have the service ask your API instead: call `GET /auth/me` with the same `Authorization` header. It answers `401` as soon as the session is gone and returns the user's current roles and permissions.
