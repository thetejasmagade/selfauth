---
"@selfauth/cli": patch
"selfauth": patch
---

The bundled agent skill (`selfauth skill install`) is rewritten.

- **New `references/backends.md`.** For each of Express, Fastify, Next.js, Gin and Flask, it gives the config file, the generated core, the route guards and ownership policy, the mailer, and the migrate, seed and create-admin commands. Before, the skill explained only Express, so an agent had no guidance for protecting a route in Gin or Flask.
- **Corrected facts.**
  - Support levels: Fastify and Next.js are production-profile on PostgreSQL, and Gin passes on every database.
  - Frontends are generated in `client/`, not `web/`.
  - The seed and first-admin commands work on every database except in-memory, with the `go run` and `python -m` forms for Gin and Flask.
  - Gin and Flask use `selfauth.config.json`.
  - The migration rules cover Gin and Flask SQL migrations and MongoDB indexes.
- **New example:** a Flask (or Gin) project.
- **A shorter `SKILL.md`** (234 lines, from 284) and a shorter description. Each "Never" rule now has the positive action beside it.
