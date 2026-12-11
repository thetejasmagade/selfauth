---
"@selfauth/cli": minor
"selfauth": minor
"@selfauth/conformance": minor
---

The Gin backend implements the token profile. It has the same routes as the TypeScript backends (`POST /auth/token`, `/auth/token/refresh`, `/auth/token/revoke`, `GET /auth/.well-known/jwks.json`), accepts `Authorization: Bearer` on every route that needs a signed-in user, reads `SELFAUTH_TOKEN_SIGNING_KEY` and `SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS`, passes all 29 `CT-JWT-*` cases on every database, and its conformance record claims the `tokens` capability. The Go core uses only the standard library; a test has the Go and TypeScript cores verify each other's tokens for ES256, EdDSA and RS256. Upgrading a generated Gin project brings the session `kind` column and the refresh-token table (SQL migration `20261210065756_selfauth_tokens`, or two new MongoDB indexes): run `go run ./cmd/migrate up` before starting the new version. Flask follows.
