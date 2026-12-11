---
"@selfauth/cli": minor
"selfauth": minor
"@selfauth/conformance": minor
---

The Flask backend implements the token profile, so every backend now does. It has the same routes as the other backends (`POST /auth/token`, `/auth/token/refresh`, `/auth/token/revoke`, `GET /auth/.well-known/jwks.json`), accepts `Authorization: Bearer` on every route that needs a signed-in user, reads `SELFAUTH_TOKEN_SIGNING_KEY` and `SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS`, passes all 29 `CT-JWT-*` cases on every database, and its conformance record claims the `tokens` capability. `authentication.tokens` and `authentication.rateLimit.tokenRefresh` are no longer rejected as unknown keys. The Python core takes only the signatures from the `cryptography` package, which generated Flask projects now list in `requirements.txt`; a test has the Python and TypeScript cores verify each other's tokens for ES256, EdDSA and RS256. Upgrading a generated Flask project brings the session `kind` column and the refresh-token table (SQL migration `20261210065756_selfauth_tokens`, or two new MongoDB indexes): run `pip install -r requirements.txt` and `python -m app.cmd.migrate up` before starting the new version.
