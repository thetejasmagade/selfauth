---
title: selfauth keys generate
description: Create the signing key of the token profile (JWT access tokens). selfauth keys generate prints a private JSON Web Key for .env and its public key, for ES256, EdDSA or RS256, and writes nothing to disk.
keywords: [selfauth keys generate, signing key, JWK, SELFAUTH_TOKEN_SIGNING_KEY, ES256, EdDSA, RS256, key rotation]
---

# `selfauth keys generate`

Prints a new signing key for the [token profile](/reference/access-tokens): a private JSON Web Key as a line for `.env`, with its public key in a comment above it. The key comes from Node's `crypto` module, which uses the operating system's secure random generator. The command writes nothing to disk and sends nothing anywhere.

```text
selfauth keys generate [--algorithm ES256|EdDSA|RS256]
```

| Option | Values | Default | Meaning |
| --- | --- | --- | --- |
| `--algorithm <alg>` | `ES256`, `EdDSA`, `RS256` | `ES256` | Must match `authentication.tokens.algorithm`. `ES256` makes a P-256 key, `EdDSA` an Ed25519 key, `RS256` a 3072-bit RSA key |

## Output

The values are shortened here. Yours are complete.

```text
# Token signing key for ES256 (authentication.tokens.algorithm), kid 7lDmKqhhZaxyZ1o0tHRnvit1L_Q1SWgERVFbG1axIpw.
# A secret: keep it in .env or your secret store, never in git. Public key (served at
# /auth/.well-known/jwks.json): {"crv":"P-256","kty":"EC","x":"aqv-…","y":"3FP4…","kid":"7lDm…","alg":"ES256","use":"sig"}
SELFAUTH_TOKEN_SIGNING_KEY='{"kty":"EC","x":"aqv-…","y":"3FP4…","crv":"P-256","d":"_QaI…"}'
```

Every line is valid in a `.env` file, so you can append it directly:

```bash
npx selfauth keys generate >> .env
```

In a full-stack project the API's file is `server/.env`. Express, Fastify, Next.js and Flask read `.env` in development. Gin reads only the process environment, so load `.env` into your shell first (the [Gin guide](/gin/create-project#load-them-into-your-terminal) shows how). In production, put the value in your host's secret settings, never in the repository.

The `kid` is the key's [RFC 7638 thumbprint](https://www.rfc-editor.org/rfc/rfc7638), the same one the server puts in each token's header and in the JWKS.

## Rotating the key

Generate a new key, set it as `SELFAUTH_TOKEN_SIGNING_KEY`, and move the old value to `SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS`. The [access tokens page](/reference/access-tokens#rotate-the-key) says when you can remove the previous key.

## Checking a key

[`selfauth doctor`](./inspect#selfauth-doctor) checks the key in `.env` or the environment the same way the server does at start-up: it must be a private key, match the algorithm and be at least P-256, Ed25519 or 2048-bit RSA. It also reports a previous key that's the same as the current one.

An unknown algorithm is refused on stderr with exit code 1, so `>> .env` never appends an error message:

```text
Unsupported algorithm 'HS256'. Supported: ES256, EdDSA, RS256.
```
