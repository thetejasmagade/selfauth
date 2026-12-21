---
title: Verify tokens in another service
description: Check a SelfAuth access token in another service with only the public keys from the JWKS. Tested examples for TypeScript (jose), Go (go-jose) and Python (PyJWT), the checks every verifier must make, and why a revoked session's token is still accepted there for a few minutes.
keywords: [verify JWT, JWKS, jose, go-jose, PyJWT, access token, at+jwt, microservice, token revocation]
---

# Verify tokens in another service

Use this page when a service other than your SelfAuth API needs to know who sent a request with an access token. Your API checks the session behind every access token it receives. Your other services (a worker, a second API, a gateway) can check a token on their own instead, with only the public keys your API publishes at `GET /auth/.well-known/jwks.json`. They never need the private key, and they don't call your API on each request.

The examples below were run against a generated project with `jose` 6.3.1, `go-jose` 4.1.9 and `PyJWT` 2.15.1. Each accepted a fresh token and refused one with a changed signature. Replace `https://api.example.com` with your API's address, and `ES256` and `example-mobile` with your `tokens.algorithm` and `tokens.audience`.

## The checks

Whatever the language, always:

- pin the algorithm to the one you configured, never take it from the token;
- check that the header's `typ` is `at+jwt`, so no other kind of JWT passes;
- check `iss` and `aud` against your configuration, and `exp`, with a small leeway for clock skew.

The token's claims are `iss`, `aud`, `sub` (the user ID), `sid` (the session ID), `iat`, `exp` and `jti`. The email address, roles and permissions are only there when you turn on `tokens.claims.email` or `tokens.claims.roles`.

## Examples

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

## What another service can't know

Your own API checks the session behind every token on every request, so a signed-out, reset or suspended user is locked out at once. **Another service that only checks the signature can't see that.** It keeps accepting an access token from a revoked session until the token expires, at most `accessTokenTtlSeconds` (5 minutes by default). Role and permission claims, if you turn them on, can be as old: they are a snapshot from when the token was issued.

When that delay matters (deleting data, moving money, changing permissions), have the service ask your API instead: call `GET /auth/me` with the same `Authorization` header. It answers `401` as soon as the session is gone and returns the user's current roles and permissions.

Here's that delay in a real run: Maya signs out with her access token, your API refuses the token at once, and the TypeScript verifier above still accepts it.

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:3000/auth/logout -H "Authorization: Bearer $ACCESS"
curl -s localhost:3000/auth/me -H "Authorization: Bearer $ACCESS"
node verify.mjs "$ACCESS"
```

```text
204
{"error":{"code":"UNAUTHENTICATED","message":"Authentication required.","requestId":"f8a88982-375b-4f7b-9161-c848b7210577"}}
cc22daec-6c2d-47b5-926d-f025e54fceea
```

The Go and Python verifiers above print the same user ID.

The last line is the user ID from the token's `sub` claim: the signature is still good, and only your API knows the session has ended. Keep `accessTokenTtlSeconds` short (the default is 5 minutes, the maximum 15) if your services rely on signature checks.

## Caching the keys

Your API sends the JWKS with `Cache-Control: public, max-age=300`. The libraries above cache it, and fetch it again when a token names a `kid` they haven't seen, which is what happens after a [key rotation](./access-tokens#rotate-the-key). That's why the old key has to stay published as `SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS` for at least the token lifetime plus five minutes.
