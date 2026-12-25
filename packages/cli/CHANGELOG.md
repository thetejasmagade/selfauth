# @selfauth/cli

## 0.23.6

### Patch Changes

- dec22b6: The bundled agent skill (`selfauth skill install`) is rewritten.
  
  - **New `references/backends.md`.** For each of Express, Fastify, Next.js, Gin and Flask, it gives the config file, the generated core, the route guards and ownership policy, the mailer, and the migrate, seed and create-admin commands. Before, the skill explained only Express, so an agent had no guidance for protecting a route in Gin or Flask.
  - **Corrected facts.**
    - Support levels: Fastify and Next.js are production-profile on PostgreSQL, and Gin passes on every database.
    - Frontends are generated in `client/`, not `web/`.
    - The seed and first-admin commands work on every database except in-memory, with the `go run` and `python -m` forms for Gin and Flask.
    - Gin and Flask use `selfauth.config.json`.
    - The migration rules cover Gin and Flask SQL migrations and MongoDB indexes.
  - **New example:** a Flask (or Gin) project.
  - **A shorter `SKILL.md`** (234 lines, from 284) and a shorter description. Each "Never" rule now has the positive action beside it.
- @selfauth/migration@0.23.6
  - @selfauth/spec@0.23.6

## 0.23.5

### Patch Changes

- a10279c: Gin projects refuse to start when a key is missing from `selfauth.config.json`, as Flask projects already do. Go reads a missing key as its zero value, so a file without `authentication.password.rejectCommon` started normally and accepted common passwords, and one without `sessions.touchIntervalSeconds` wrote the session on every request. Now the server, the seed and the migrate command stop with `authentication.password.rejectCommon is required`, listing each missing key. The optional keys are unchanged: the `authentication.tokens` block and its keys, `rateLimit.tokenRefresh`, and the roles you define. A generated configuration has every key, so only a file with keys deleted by hand is affected: run `npx selfauth validate`, which reports the same keys, and add them back.
- @selfauth/migration@0.23.5
  - @selfauth/spec@0.23.5

## 0.23.4

### Patch Changes

- b18c91c: `selfauth validate` and `selfauth doctor` report keys left out of the configuration. Both used to fill a missing key with its default and pass, but the Flask server refuses such a file, the TypeScript type rejects it, and the Gin server reads a missing value as zero or `false`. A Gin project without `authentication.password.rejectCommon`, for example, started normally and accepted common passwords. Now each missing key is an error that names it and its default, such as `config authentication.password.rejectCommon: missing; keep every key of the configuration (the default is true)`. The roles you define and the keys inside `authentication.tokens` are not checked: every backend fills in the token defaults.
- @selfauth/migration@0.23.4
  - @selfauth/spec@0.23.4

## 0.23.3

### Patch Changes

- acdb3c2: Flask projects: three fixes.
  
  - `python -m app.cmd.server` reads `.env` again. It checked the environment before loading the file, so on a fresh project it stopped with `SELFAUTH_APP_BASE_URL is required` unless you had exported the variables yourself. The migrate, seed and create-admin commands, `npm run dev` with a frontend, and `app.wsgi` under another WSGI server were not affected. To fix an existing project, add `env_file.load()` as the first line inside the `try:` in `app/cmd/server.py`, with `from .. import env_file` among the imports.
  - `pytest` no longer fails once you add a migration that creates a `notes` table. `test_your_own_tables_and_rows_are_untouched` made its own `notes` table and then applied every migration in `db/migrations/`, yours included. It now applies only SelfAuth's migrations.
  - `GET /auth/sessions` includes each session's `createdAt` again, as the other backends do. A comment had swallowed the field, so the account page of a React or Vue frontend showed "since Invalid Date" next to each device. To fix an existing project, move `"createdAt": iso(s.created_at),` in `list_sessions` (`app/auth/service.py`) out of the comment that ends the line before it.
- @selfauth/migration@0.23.3
  - @selfauth/spec@0.23.3

## 0.23.2

### Patch Changes

- Updated dependencies [a4f8f1c]
  - @selfauth/spec@0.23.2
  - @selfauth/migration@0.23.2

## 0.23.1

### Patch Changes

- c81f1a7: `selfauth db generate` works for every schema change on Prisma projects. It used `prisma migrate dev --create-only`, which asks for confirmation before a change that loses data (dropping a column, for example) and refuses to run without a terminal, so the CLI could not create those migrations. It now writes the migration from `prisma migrate diff` between your development database and `schema.prisma`, with no prompt; `selfauth db plan` still flags the destructive change for approval. With no schema changes it prints `No schema changes.` and writes nothing, instead of an empty migration. It asks you to apply pending migrations first, so a new migration never repeats theirs.
- 2839341: Generated projects use newer patch and minor versions of their dependencies: Mongoose 9.13.4, Vite 8.4.2, vue-tsc 3.4.1, vue-router 5.7.0 and react-router 8.5.4.
- Updated dependencies [c81f1a7]
  - @selfauth/migration@0.23.1
  - @selfauth/spec@0.23.1

## 0.23.0

### Minor Changes

- 4f9bb81: `selfauth init --tokens` (and a wizard question, "Will mobile apps or other services call this API?", default no) turns on the token profile in a new project on any backend: it writes `authentication.tokens` into the configuration (issuer `http://localhost:3000`, audience the project name) and a placeholder for `SELFAUTH_TOKEN_SIGNING_KEY` into `.env.example`. `selfauth add --tokens` does the same for an existing Express or Fastify project. The new `selfauth keys generate [--algorithm ES256|EdDSA|RS256]` prints a new private signing key as a `.env` line, with its public key and `kid` in a comment, and writes nothing to disk (`npx selfauth keys generate >> .env`). `selfauth doctor` now reports, when the profile is on, a signing key that is missing or that the server would refuse, a previous key equal to the current one, and an `http://` issuer in production. The generated Express, Fastify and Next.js tests run a token round trip when the profile is on.

### Patch Changes

- 2563d4e: Fastify now claims the production profile on PostgreSQL, like Express, after a review against the Express adapter (docs/security-review.md). Fixes from that review:
  
  - `selfauth add --tokens` on Express and Fastify: the generated setup now passes `SELFAUTH_TOKEN_SIGNING_KEY` (and the previous key) to SelfAuth. Before, the app refused to start even with the key set.
  - Generated Fastify apps keep Node's 300-second limit on receiving a request (Fastify turns it off by default), and `selfAuthServerOptions()` sets it for `selfauth add`.
  - Generated Fastify apps answer a URL that can't be decoded, or an over-long path parameter, with the SelfAuth error envelope and a request id instead of Fastify's own error body.
  - Generated Express and Fastify apps answer a request body they can't read (an unsupported charset, a body that won't decompress, a wrong `Content-Length`) with `400 VALIDATION_FAILED` instead of `500`, and no longer log it as a server error.
- f76ef38: Next.js now claims the production profile on PostgreSQL, after a review against the Express adapter (docs/security-review.md). A generated Next.js server now refuses to start in production when `http.trustProxy` is `false`: route handlers can't see the connection, so every visitor would share one per-address rate-limit bucket and one visitor could lock everyone out of signing in. The generated configuration already sets `1`; `selfauth doctor` says so too.
- 8dcc6d7: Documentation for the token profile: a "Use tokens from a mobile app or another service" chapter in each backend guide, a "Verify tokens in another service" page with TypeScript, Go and Python examples, and token errors in the error reference. The agent skill gains a rule: cookies for browser apps, tokens only for native apps and other services. Generated Express projects now log the full path of requests answered inside the `/auth` and `/api` routers (it was logged without the prefix).
- @selfauth/migration@0.23.0
  - @selfauth/spec@0.23.0

## 0.22.0

### Minor Changes

- eb474b7: The Express backend implements the token profile (`TOKEN_PROFILE.md`): with `authentication.tokens.enabled` and a private JWK in `SELFAUTH_TOKEN_SIGNING_KEY`, it issues short-lived JWT access tokens (`POST /auth/token`), rotates single-use refresh tokens (`/auth/token/refresh`, `/auth/token/revoke`), publishes its keys at `/auth/.well-known/jwks.json`, and accepts `Authorization: Bearer` on every route that needs a signed-in user. It passes all 29 `CT-JWT-*` cases on memory, PostgreSQL, MySQL, SQLite and MongoDB, and its conformance record now claims the `tokens` capability. Signing and verification use `node:crypto`, so no dependency is added. See the new "Access tokens (JWT)" reference page. The profile stays off unless you turn it on, and nothing changes for cookie sessions.
  
  Every generated project gets a new migration, `20261210065756_selfauth_tokens` (Gin and Flask included, so later releases only add code): a nullable `kind` column on `auth_sessions` with the default `cookie`, the `token_reuse` revocation reason, and the `auth_refresh_tokens` table. It only adds things, so `selfauth db plan` reports it as safe; run `selfauth upgrade`, then apply it. MongoDB projects get the `auth_refresh_tokens` collection and its indexes from `npm run db:migrate`. Session lists now report each session's `kind`.
  
  `@selfauth/conformance`: the runner executes cases that `require` a capability. It maps the token operations to HTTP, sends them (and steps with `bearer`) as a native client, adds the `jwt` and JWKS views and `query` on `rawRequest`, and implements `forgeToken` and `rotateSigningKey` through the driver's `tokenKeys()` and `rotateSigningKey()`. An empty `set-cookie` list no longer counts as a header. CT-JWT-006 now asserts at least one `csrf.rejected` event, because SEC-CSRF-005 rate-limits them per address.
- ab35b8d: The Fastify and Next.js backends implement the token profile too. They have the same routes as Express (`POST /auth/token`, `/auth/token/refresh`, `/auth/token/revoke`, `GET /auth/.well-known/jwks.json`), accept `Authorization: Bearer` on every route that needs a signed-in user (Next.js: `route`, `protect` and the auth handler), pass all 29 `CT-JWT-*` cases on every database, and their conformance records claim the `tokens` capability. The Next.js frontend is unchanged: it keeps the session cookie, and its proxy forwards an `Authorization` header untouched. Gin and Flask follow.
- 705f69b: The Flask backend implements the token profile, so every backend now does. It has the same routes as the other backends (`POST /auth/token`, `/auth/token/refresh`, `/auth/token/revoke`, `GET /auth/.well-known/jwks.json`), accepts `Authorization: Bearer` on every route that needs a signed-in user, reads `SELFAUTH_TOKEN_SIGNING_KEY` and `SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS`, passes all 29 `CT-JWT-*` cases on every database, and its conformance record claims the `tokens` capability. `authentication.tokens` and `authentication.rateLimit.tokenRefresh` are no longer rejected as unknown keys. The Python core takes only the signatures from the `cryptography` package, which generated Flask projects now list in `requirements.txt`; a test has the Python and TypeScript cores verify each other's tokens for ES256, EdDSA and RS256. Upgrading a generated Flask project brings the session `kind` column and the refresh-token table (SQL migration `20261210065756_selfauth_tokens`, or two new MongoDB indexes): run `pip install -r requirements.txt` and `python -m app.cmd.migrate up` before starting the new version.
- d7984d1: The Gin backend implements the token profile. It has the same routes as the TypeScript backends (`POST /auth/token`, `/auth/token/refresh`, `/auth/token/revoke`, `GET /auth/.well-known/jwks.json`), accepts `Authorization: Bearer` on every route that needs a signed-in user, reads `SELFAUTH_TOKEN_SIGNING_KEY` and `SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS`, passes all 29 `CT-JWT-*` cases on every database, and its conformance record claims the `tokens` capability. The Go core uses only the standard library; a test has the Go and TypeScript cores verify each other's tokens for ES256, EdDSA and RS256. Upgrading a generated Gin project brings the session `kind` column and the refresh-token table (SQL migration `20261210065756_selfauth_tokens`, or two new MongoDB indexes): run `go run ./cmd/migrate up` before starting the new version.

### Patch Changes

- eb474b7: The migration review now reads each pending migration against the migrations before it. For MySQL, a `MODIFY` that only appends values to an `ENUM` column (the way MySQL adds an enum value) no longer counts as a destructive type change, so `selfauth db migrate` applies the token profile migration without `--approve-destructive`. Any other `MODIFY` or `CHANGE`, including one that removes, reorders or renames a value, still needs approval.
- Updated dependencies [eb474b7]
  - @selfauth/migration@0.22.0
  - @selfauth/spec@0.22.0

## 0.21.0

### Patch Changes

- Updated dependencies [975aaf8]
  - @selfauth/spec@0.21.0
  - @selfauth/migration@0.21.0

## 0.20.0

### Minor Changes

- 90c8abd: Next.js support, as a backend and as a frontend.
  
  - `selfauth init --backend next` generates a Next.js app whose API is SelfAuth: the authentication routes are one App Router route handler, and your own routes are `route.ts` files built with `withAuth` (`auth.protect(...)`, deny by default, or `auth.route(...)`). Every database works; all 90 conformance cases pass on the memory, PostgreSQL, SQLite and MySQL stores (MongoDB in CI).
  - `--frontend next` generates the same account pages for a Next.js app. With `--backend next` the pages and the API are one package; with Express, Fastify, Gin or Flask it is a Next.js app in `client/` whose `src/proxy.ts` forwards `/auth` and `/api` to the backend at run time (`SELFAUTH_API_TARGET`). The browser suite runs Vue, React and Next.js against every backend.
  - Route handlers cannot see the connection address, so the client address is read from `X-Forwarded-For` using `http.trustProxy`; the generated configuration sets `1`, and `selfauth doctor` warns when it is off.
  - The configuration schema and the manifest accept `next` as a backend and as a frontend.
  - `selfauth add` does not apply to an existing Next.js app: new projects only.

### Patch Changes

- Updated dependencies [90c8abd]
  - @selfauth/spec@0.20.0
  - @selfauth/migration@0.20.0

## 0.19.0

### Minor Changes

- 81a7c07: A friendlier terminal experience. On a terminal, `selfauth init` starts with a banner, numbers its questions ("1/4 Backend"), shows a summary box of your choices with the files grouped by folder before it asks to create them, and highlights the commands in "Next steps". `selfauth --help` starts with the banner, and every command's ✓ ⚠ ✗ markers are coloured. Nothing changes when output is not a terminal (pipes, CI, `--yes`, `--dry-run`) or when `NO_COLOR` is set, so scripts and logs see the same plain text as before.

### Patch Changes

- @selfauth/migration@0.19.0
  - @selfauth/spec@0.19.0

## 0.18.0

### Minor Changes

- 9a3fb71: Flask (Python) is a supported backend: `selfauth init --backend flask`. It is a Python port of the core behind a Flask adapter, held to the same 90 conformance cases as the other backends on every store (PostgreSQL via psycopg, MySQL via PyMySQL, SQLite via `sqlite3`, MongoDB via PyMongo, and in-memory), published at the authorization level. Any database, with or without a Vue or React frontend (`server/` + `client/`); the CLI composes the project from the parts you choose. `selfauth db`, `doctor`, `validate`, `diff` and `upgrade` work on Flask projects. `selfauth add` does not apply to Python. The configuration's `adapter.backend` and the manifest's `options.backend` accept `flask`.
  
  A Flask project has a virtual environment and `requirements.txt`, runs with `python -m app.cmd.server`, migrates with `python -m app.cmd.migrate up` and reads `.env` itself in development. The docs have a Flask guide, a Python server reference and a Python Resend mailer.

### Patch Changes

- Updated dependencies [9a3fb71]
  - @selfauth/spec@0.18.0
  - @selfauth/migration@0.18.0

## 0.17.0

### Minor Changes

- b0cc30b: `selfauth db plan` no longer asks for approval when you create a table or add a column or index to your own tables. It used to report every change to a table outside SelfAuth's list as `not_owned` and refuse to migrate without `--approve-destructive`, which taught people to approve without reading. The ownership rule now works the way it was meant to: a migration SelfAuth ships may only change SelfAuth's tables (`not_owned` otherwise), a migration you write may change your own tables freely, and changing a SelfAuth table (`auth_…`) from your own migration is reported as the new `selfauth_table` finding. Statements that lose data (drops, type changes, renames, deletes) still need approval for every table. Every finding now prints a sentence saying what it means, and a locked or failed migration prints the tool's own output.
- 368fd3d: Gin projects get the same migration safety review as Prisma ones: `selfauth db plan` and `selfauth db migrate` now read the SQL in `db/migrations/`, flag changes that lose data or touch SelfAuth's tables, and `migrate` refuses them without `--approve-destructive`. Also for Gin: a handler that calls `c.Error(err)` now answers a 500 in the standard error format (with the error in the server log) instead of an empty 200; the server binds its port before printing "Listening", and a busy port is one clear error; generated Go files are gofmt-clean whatever the module name sorts like; and in a project with a frontend, `npm run db:seed`, `db:create-admin`, `db:migrate` and `db:status` load `server/.env` like `npm run dev` does. Fastify reports a failed start in one line (for example a busy port) instead of a stack trace.
- 0eb5b0b: Your routes now get the database. `mountRoutes(app, auth, db)` (Express and Fastify) receives the Prisma client, or the Mongoose connection on MongoDB, that SelfAuth already uses, so your own tables need no second client. Gin's `routes.Register(r, a, db)` receives a `store.DB` with `SQL` (`*sql.DB` on PostgreSQL, MySQL and SQLite) or `Mongo` (`*mongo.Database`). `db` is undefined (Gin: empty) on the in-memory store. The example `/api/hello` route also says whether a database is connected.
  
  Upgrading: if you edited `src/routes/index.ts` (Gin: `internal/routes/routes.go`), `selfauth upgrade` keeps your file and writes a `.selfauth-new` proposal; add the `db` parameter to your `mountRoutes` / `Register` signature so it matches the updated `server.ts` / `cmd/server/main.go`.

### Patch Changes

- 84f63fe: Generated projects now ignore SQLite database files (`*.db`, `*-journal`, `*-shm`, `*-wal`) in `.gitignore`, so a development database is never committed. The Express server now reports a failed start (for example "Could not start on port 3000: … address already in use") and exits with code 1, instead of printing "Listening" and quitting. `selfauth db migrate` now prints the migration tool's own output when a migration fails, and explains a locked SQLite database (stop the running server, then migrate).
- a9a6c6b: Fix `npm install` failing at once on Windows during `selfauth init`, `add` and `add-frontend`. Windows runs `npm`, `pnpm` and `yarn` as `.cmd` scripts, which Node cannot start without a shell, so the install never ran and no reason was shown. The commands now go through the shell with quoted arguments, and a failure says why.
- Updated dependencies [b0cc30b]
  - @selfauth/migration@0.17.0
  - @selfauth/spec@0.17.0

## 0.16.0

### Minor Changes

- 8afd018: `selfauth init --backend gin` now works with every database: PostgreSQL, MySQL, SQLite and MongoDB as well as the in-memory store. MySQL and SQLite share a `database/sql` store (the schema is the one derived from the PostgreSQL reference, written to `db/migrations`); MongoDB has its own store with the same collections and documents as the TypeScript one and creates indexes instead of migrations. Only the code of the database you choose is generated. All 90 conformance cases pass on each (MySQL and SQLite verified locally, MongoDB in CI), and `selfauth db`, `doctor`, `validate`, `diff` and `upgrade` work with them.
- f690bcc: `selfauth init --backend gin --frontend vue|react` now works. The Go module goes in `server/` next to the frontend in `client/`, with a thin npm root (`npm run dev` starts both, `db:*`, `build`, `typecheck` and `test` wrap the Go commands) and a `scripts/dev-server.mjs` that loads `server/.env` for the Go server. `doctor`, `validate`, `diff`, `upgrade` and `db` work on it. The browser end-to-end suite now also runs against the Go server for both frontends.
- 2f5390f: `selfauth skill install --global` (or `-g`) installs the agent skill into your home folder (`~/.claude/skills/selfauth/`, `~/.agents/skills/selfauth/`, `~/.cursor/skills/selfauth/`), so every project has it. It can't be combined with a project folder; `--agent`, `--update` and `--dry-run` work as before.

### Patch Changes

- @selfauth/migration@0.16.0
  - @selfauth/spec@0.16.0

## 0.15.1

### Patch Changes

- 97d49bf: Fix stale help text: `selfauth init --help` and `selfauth list` now say the generated frontend is in `client/` (not `web/`), and `list` no longer calls MongoDB planned.
- @selfauth/migration@0.15.1
  - @selfauth/spec@0.15.1

## 0.15.0

### Minor Changes

- a109eea: Add a Gin (Go) backend. `selfauth init --backend gin` generates an API-only Go project (PostgreSQL via pgx, or the in-memory store): a Go port of the authentication core behind a Gin adapter, held to the same 90 conformance cases as Express and Fastify on both stores. `doctor`, `validate`, `diff`, `upgrade` and `db` work on it; `add` does not apply to Go. The configuration schema accepts `adapter.backend: "gin"` (with `orm: "none"`) and the manifest records the backend and the Go module path.

### Patch Changes

- Updated dependencies [a109eea]
  - @selfauth/spec@0.15.0
  - @selfauth/migration@0.15.0

## 0.14.0

### Minor Changes

- cd70f2b: MongoDB is a supported database: `selfauth init --database mongodb` (and `selfauth add --database
  mongodb`) for Express and Fastify, through Mongoose 9.
  
  - Its own store, not derived from SQL (ADR 0026). No transactions: the credential and the role links
    are embedded in the user document so creating a user is one atomic write; tokens, sessions and
    roles use conditional updates; rate limits use compare-and-swap. It works on a standalone server
    and on a replica set. Every lookup key is checked to be a string, so a request cannot smuggle a
    query operator into a filter.
  - Indexes, not migrations: `selfauth db migrate` (or `npm run db:migrate`) creates the missing indexes
    and never drops one; `selfauth db plan` lists them. The unique email index is what keeps accounts
    unique, so the server refuses to start without the indexes.
  - Claimed at authorization level, not production, until its production profile has been reviewed.
  - The conformance run uses a real MongoDB in CI (`scripts/dialect-conformance.mjs mongodb`); the test
    helpers now sit behind `test/database.ts` so another database replaces one file.

### Patch Changes

- Updated dependencies [cd70f2b]
  - @selfauth/spec@0.14.0
  - @selfauth/migration@0.14.0

## 0.13.0

### Minor Changes

- 351a600: MySQL is a supported database: `selfauth init --database mysql` (and `selfauth add --database mysql`)
  for Express and Fastify, with the same 90 conformance cases passing on a real MySQL 8.
  
  - Prisma 7 with the MariaDB driver adapter (`@prisma/adapter-mariadb`), so it works with MySQL 8 and
    MariaDB. `DATABASE_URL=mysql://user:password@host:3306/db`; create the empty database, then
    `selfauth db migrate`.
  - Derived from the tested PostgreSQL reference at generation time (ADR 0025), like SQLite. Tables use
    the exact-byte `utf8mb4_bin` collation, because MySQL's default ignores case and accents and two
    different emails or rate-limit keys could collide. The rate-limit row lock is an upsert that
    changes nothing plus `SELECT ... FOR UPDATE`, which avoids the deadlock `INSERT IGNORE` causes.
  - `@selfauth/migration`'s SQL safety analysis reads MySQL's backtick-quoted SQL and flags `MODIFY`,
    `CHANGE`, `DROP FOREIGN KEY`, `RENAME TABLE` and `DROP DATABASE`.
  - Claimed at authorization level, not production, until its production profile has been reviewed.

### Patch Changes

- Updated dependencies [351a600]
  - @selfauth/spec@0.13.0
  - @selfauth/migration@0.13.0

## 0.12.0

### Minor Changes

- 8147603: SQLite is a supported database: `selfauth init --database sqlite` (and `selfauth add --database sqlite`)
  for Express and Fastify, with the same 90 conformance cases passing.
  
  - One file, no server to run. `DATABASE_URL=file:./app.db`; `selfauth db migrate` creates the file.
    Uses Prisma 7 with `better-sqlite3`.
  - Derived from the tested PostgreSQL reference at generation time instead of copied (ADR 0025): the
    schema and the PostgreSQL-specific parts of the store are transformed, the migration is generated
    by Prisma, and CI runs the whole conformance suite, including the concurrent cases, against the
    derived code for both backends.
  - Claimed at authorization level, not production: it is one file on one host, and the production
    profile expects a rate-limit store shared across instances.
  - The configuration schema and the manifest accept `mysql` as a database name (not implemented
    yet; `createAuth()` and `selfauth upgrade` refuse it, as they do MongoDB).
  - `selfauth db status` and `db plan` treat a SQLite file that does not exist yet as "nothing
    applied" instead of failing.

### Patch Changes

- Updated dependencies [8147603]
  - @selfauth/spec@0.12.0
  - @selfauth/migration@0.12.0

## 0.11.0

### Minor Changes

- 664fcf7: Security fixes from an automated hostile review (see `docs/security-review.md`).
  
  - **Per-account login and password-change rate limits could be bypassed by concurrent requests.**
    The limit was read before the password hash and counted after it, so parallel guesses all passed
    the check (20 of 20 evaluated against a limit of 5). The attempt is now counted atomically before
    the hash and cleared by a verified password. Regenerate or `selfauth upgrade` to get the fix in
    `src/auth/core/service.ts`.
  - On PostgreSQL, a request with a malformed `:id` (for example `DELETE /auth/sessions/not-a-uuid`)
    returned 500; it is now `404 NOT_FOUND`, as with the in-memory store (`src/auth/stores/prisma.ts`).
  - `init` and `add` refuse an app base URL with spaces, control characters or a non-http(s) scheme.
  - The conformance suite grows from 87 to 90 cases: `CT-RATE-006` and `CT-PWCHG-004` (concurrent
    guesses against the limits) and `CT-SESS-006` (malformed session id). The runner's `concurrent`
    step now reports `errorCodes`, so a case can count how many attempts a limit let through.
- eb0cd7c: `selfauth add` now works on existing Fastify projects, and the browser tests run against Fastify.
  
  - `add` and `detect` recognise Fastify (`--backend fastify` overrides when both frameworks are
    dependencies), write the same `<src>/selfauth/` folder and a Fastify `setup.ts`, and print the
    Fastify wiring: `Fastify({ ...selfAuthServerOptions() })`, `await setupSelfAuth(app)`,
    `app.setErrorHandler(selfauth.errorHandler)`. `selfAuthServerOptions()` carries the body limit,
    trusted-proxy setting and request-id rule, which Fastify only accepts when the app is created.
  - The Playwright suite runs the Vue and React frontends against both the Express and the Fastify
    backends (24 tests).
- 2da4e04: `selfauth init` is now an interactive wizard when it runs in a terminal without `--yes`.
  
  - Arrow-key menus (or press a number) for backend, database and frontend, each with a one-line
    hint, instead of typing a word and finding out about a typo later.
  - It also asks for the project folder, your application permissions, where your frontend runs
    (API-only projects) and whether to run `npm install`.
  - A bad answer is explained and asked again at once; flag values are checked before anything is
    asked; Ctrl-C cancels with exit code 130 and writes nothing.
  - Flags still answer their question in advance. With `--yes`, or without a terminal, nothing is
    asked, exactly as before.
- 6a2bc93: Full-stack projects no longer ship the notes demo. `init --frontend vue|react` now generates the
  five account screens, the account page and the guards, and the API has the same single protected
  example route as an API-only project. The demo's permissions (`notes.*`) and the `support` role are
  not added to `selfauth.config.ts`, and the nav bar has no demo link.
  
  The reference apps keep the notes example for the browser tests; generation removes it with exact
  replacements and fails loudly if a reference file changes. Existing projects are not touched:
  `selfauth upgrade` reports the notes files as removed from the template and leaves them alone.

### Patch Changes

- Updated dependencies [664fcf7]
- Updated dependencies [eb0cd7c]
- Updated dependencies [2da4e04]
- Updated dependencies [6a2bc93]
  - @selfauth/spec@0.11.0
  - @selfauth/migration@0.11.0

## 0.10.0

### Minor Changes

- 9dc30ee: The Vue and React starter pages are now plain, unstyled HTML. The stylesheet (`web/src/style.css`, or `client/src/style.css`) and the styling-only class names are gone, so you can bring your own design system without undoing ours. The semantic markup is unchanged (labels, `role="alert"`, `autocomplete`, password inputs).

### Patch Changes

- Updated dependencies [9dc30ee]
  - @selfauth/spec@0.10.0
  - @selfauth/migration@0.10.0

## 0.9.0

### Minor Changes

- f66dcce: Fastify is a second backend: `selfauth init --backend fastify` (API only, or full-stack with a Vue or React client) generates a Fastify 5 project with the same core, stores, tests and frontends as the Express one, behind a Fastify adapter in `src/auth/fastify/`. All 87 conformance cases pass on it with the in-memory store and with PostgreSQL; it is published at the authorization level (production-profile review is pending). The configuration schema accepts `adapter.backend: "fastify"`, the manifest records `options.backend`, `upgrade`/`doctor`/`validate` work on Fastify projects, and there are manual templates `fastify/`, `fastify-vue/` and `fastify-react/`. `selfauth add` (existing projects) still supports Express only; `detect` and `add` point Fastify apps to `init --backend fastify`. The generated Fastify server listens on `HOST` (default `0.0.0.0`).

### Patch Changes

- Updated dependencies [f66dcce]
  - @selfauth/spec@0.9.0
  - @selfauth/migration@0.9.0

## 0.8.1

### Patch Changes

- 71cdbb1: Docs: list the three frontend pages to edit when you change the password length.
- 5ee63a8: Reverts the shared root `selfauth.config.json` added in 0.8.0. The password length is set again in the server's `selfauth.config.ts` only, and generated projects no longer have the root file, `scripts/sync-config.mjs`, the `sync`/`pre*` scripts or the copies in `server/` and `client/`. The frontend's register, reset and account pages go back to a fixed `minlength` hint, and the docs now list the three pages to edit when you change the password length. Projects made with 0.8.0 can delete the root `selfauth.config.json`, `scripts/` and the copies, and the `sync` and `pre*` scripts, though leaving them does no harm.
- Updated dependencies [71cdbb1]
- Updated dependencies [5ee63a8]
  - @selfauth/spec@0.8.1
  - @selfauth/migration@0.8.1

## 0.8.0

### Minor Changes

- f1e6cc1: Full-stack projects get one root `selfauth.config.json` for the settings the browser needs too (the password length limits). Edit it once: the server's config and the frontend's register, reset and account screens both read it, so the form can no longer disagree with the server. Each package imports a copy inside its own folder, written by `npm run sync` (run automatically before `dev`, `build`, `test` and `typecheck`), so the build, tsconfig and Vite are unchanged. `selfauth doctor` warns when a copy is stale. Existing projects keep working; `selfauth upgrade` adds the frontend's copy.

### Patch Changes

- Updated dependencies [f1e6cc1]
  - @selfauth/spec@0.8.0
  - @selfauth/migration@0.8.0

## 0.7.0

### Minor Changes

- 7dbea79: The default minimum password length is now 8 (was 12). 8 is the floor the specification allows
  (SEC-PWPOLICY-001), and common-password rejection stays on by default. Projects set it in
  `selfauth.config.ts` (`authentication.password.minLength`, up to 1024); existing projects keep the value
  in their own config. The generated frontends' hint and `minlength` attribute follow the default,
  conformance case CT-REG-005 now checks the boundary at 8 (7 rejected, 8 accepted), and `selfauth doctor` no
  longer warns about every project for having a minimum below 12.

### Patch Changes

- 19eb350: `selfauth db` now explains a missing `DATABASE_URL` instead of ending in Prisma's bare "Connection url is
  empty". It reads the environment and the project's `.env` itself (tolerating CRLF line endings, a byte-order
  mark and quotes), hands the value to Prisma explicitly, ignores an empty shell variable that would hide
  `.env`, and reports what it found, where it looked, and when the value is the `.env.example` placeholder
  or not a PostgreSQL URL. The database guide gains a troubleshooting section (URL-encoding passwords, and
  using a direct or session-mode connection for migrations on Supabase and other pooled databases).
- Updated dependencies [19eb350]
- Updated dependencies [7dbea79]
  - @selfauth/migration@0.7.0
  - @selfauth/spec@0.7.0

## 0.6.0

### Minor Changes

- 21d7f85: Full-stack projects are now two real packages. `selfauth init --frontend vue|react` makes `server/` (the
  Express API: its own `package.json`, `tsconfig`, `.env.example`, `src/`, `test/`, `prisma/`) and `client/`
  (the Vue or React app) in one npm workspace, with a thin root: `package.json` (`npm run dev` starts both,
  one `npm install` installs both), `README.md` and `.gitignore`. API-only projects are unchanged.
  
  - Each package has its own `selfauth.manifest.json`. `doctor`, `validate`, `diff` and `upgrade` run at the
    workspace root over both packages, or inside either package; `db` finds the server from anywhere.
  - `selfauth upgrade --reorganize` also moves an existing full-stack project (made with 0.5 or earlier)
    into this layout: whole folders move, `package.json` and the manifest are split, the root is created,
    and your own files, `.env`, scripts and dependencies come along. Round-trip tests restore exactly what
    `init` writes.
  - Prisma is found in a parent folder (npm hoists it to the workspace root), and `detect` no longer flags
    SelfAuth's own files in a workspace as foreign authentication code.
  - The ownership manifest gains the `server` and `client` layouts and `structure: 3`.

### Patch Changes

- d526c8a: `selfauth db …` now works on Windows. It ran Prisma through `node_modules/.bin/prisma`, a shell script that
  Windows cannot execute, so `selfauth db plan` failed with an empty message (`prisma migrate status
  failed:`). The CLI now starts Prisma's entry script with Node, which works everywhere, finds Prisma in a
  parent folder (npm workspaces hoist it), and says what is wrong when Prisma is not installed or the
  process cannot start, instead of an empty message.
- Updated dependencies [21d7f85]
- Updated dependencies [d526c8a]
  - @selfauth/migration@0.6.0
  - @selfauth/spec@0.6.0

## 0.5.0

### Minor Changes

- 4df71a2: Generated projects now have a proper folder structure. The app files that used to sit side by side in
  `src/` are grouped by responsibility: `src/config/` (selfauth.config.ts, env.ts, dev-config.ts),
  `src/email/mailer.ts`, `src/db/store.ts`, `src/http/` (errors, request-id) and `src/routes/`. In `web/`,
  the five SelfAuth screens (login, register, verify email, forgot and reset password) moved to
  `src/pages/auth/`, leaving `src/pages/` for the app's own pages. The generated README shows the layout. `selfauth add` uses the same grouping under `<src>/selfauth/`.
  
  Projects made with 0.3 or earlier keep working with `doctor` and `validate`. `selfauth upgrade
  --reorganize` moves them to the new layout (moves the files, rewrites the relative imports, updates the
  manifest, including `web/` pages); a round-trip test proves it restores exactly what a new project has. `upgrade` itself asks
  you to run it first, because the new templates import each other from the new places.
  
  The ownership manifest records `options.structure`.

### Patch Changes

- Updated dependencies [4df71a2]
  - @selfauth/migration@0.5.0
  - @selfauth/spec@0.5.0

## 0.4.0

### Minor Changes

- bf61fa0: The agent skill now answers questions about SelfAuth, not only performs integrations. It bundles the
  user guides (usage, existing projects, database, deployment, customization, upgrading, limits, API) next
  to the specifications, adds a question-to-answer map, and tells agents to answer from those files, cite
  requirement IDs, separate supported / planned / unsupported, and state that no independent audit has
  been done.

### Patch Changes

- Updated dependencies [bf61fa0]
  - @selfauth/spec@0.4.0
  - @selfauth/migration@0.4.0

## 0.3.0

### Minor Changes

- a649786: Existing projects in any layout.
  
  - `selfauth add --src <folder>`: write under `<folder>/selfauth/` when the code is not in `src/`. Without
    it, `add` finds the folder from the Express entry file. It refuses, before writing, when `tsconfig.json`
    would not compile the new folder.
  - `selfauth add-frontend`: adds the authentication module (client, session state, route guards, `<Can>`)
    to an existing Vue or React app, in any folder or repository. It writes new files only, with its own
    manifest, and generates no pages. `validate`, `doctor`, `diff` and `upgrade` work in that folder.
  - `selfauth detect` reports the source folder, the Express entry file, monorepo packages and frontends,
    with the command to run in each. The agent skill gained a project-layouts reference.
  - The ownership manifest records `srcDir` and the new `frontend` layout.

### Patch Changes

- Updated dependencies [a649786]
  - @selfauth/migration@0.3.0
  - @selfauth/spec@0.3.0

## 0.2.0

### Minor Changes

- 7364ff3: Conformance levels and quality gates.
  
  - `@selfauth/conformance`: `runSuite`, `evaluateLevels` and the adapter record (compliance levels with
    evidence-backed sign-offs), requirement areas, and a generated support-matrix document.
  - `selfauth init` projects now include a smoke test suite (`npm test`, Node's built-in runner, no extra
    dependencies) that exercises the project's own authentication wiring.
  - The Express adapter refuses configuration it cannot honour (for example MongoDB), at start-up.
  - Documentation: data retention after account deletion, security review, HTTPS and HSTS.

### Patch Changes

- Updated dependencies [7364ff3]
  - @selfauth/spec@0.2.0
  - @selfauth/migration@0.2.0

## 0.1.0

### Minor Changes

- 28d295e: First public release (0.1.0).
  
  - `selfauth init` (Express + PostgreSQL/Prisma or in-memory, optional Vue or React frontend), `add` for existing Express projects, `detect`, `doctor`, `validate`, `diff`/`upgrade`, `db …`, and `skill install` for coding agents.
  - The specification, configuration schema and requirement tooling (`@selfauth/spec`), migration safety analysis (`@selfauth/migration`), and the conformance suite (`@selfauth/conformance`).
  - `selfauth`: the short name, so `npx selfauth` runs the CLI.

### Patch Changes

- Updated dependencies [28d295e]
  - @selfauth/spec@0.1.0
  - @selfauth/migration@0.1.0
