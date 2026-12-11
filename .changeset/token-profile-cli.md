---
"@selfauth/cli": minor
"selfauth": minor
---

`selfauth init --tokens` (and a wizard question, "Will mobile apps or other services call this API?", default no) turns on the token profile in a new project on any backend: it writes `authentication.tokens` into the configuration (issuer `http://localhost:3000`, audience the project name) and a placeholder for `SELFAUTH_TOKEN_SIGNING_KEY` into `.env.example`. `selfauth add --tokens` does the same for an existing Express or Fastify project. The new `selfauth keys generate [--algorithm ES256|EdDSA|RS256]` prints a new private signing key as a `.env` line, with its public key and `kid` in a comment, and writes nothing to disk (`npx selfauth keys generate >> .env`). `selfauth doctor` now reports, when the profile is on, a signing key that is missing or that the server would refuse, a previous key equal to the current one, and an `http://` issuer in production. The generated Express, Fastify and Next.js tests run a token round trip when the profile is on.
