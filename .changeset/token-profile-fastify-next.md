---
"@selfauth/cli": minor
"selfauth": minor
"@selfauth/conformance": minor
---

The Fastify and Next.js backends implement the token profile too. They have the same routes as Express (`POST /auth/token`, `/auth/token/refresh`, `/auth/token/revoke`, `GET /auth/.well-known/jwks.json`), accept `Authorization: Bearer` on every route that needs a signed-in user (Next.js: `route`, `protect` and the auth handler), pass all 29 `CT-JWT-*` cases on every database, and their conformance records claim the `tokens` capability. The Next.js frontend is unchanged: it keeps the session cookie, and its proxy forwards an `Authorization` header untouched. Gin and Flask follow.
