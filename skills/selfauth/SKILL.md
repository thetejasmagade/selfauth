---
name: selfauth
description: Authentication with SelfAuth. Generates email/password login, sessions, RBAC and route protection with the SelfAuth CLI for Express, Fastify, Next.js, Gin or Flask, with Vue, React or Next.js frontends. Use to add auth to a new project, an existing app or a monorepo; to diagnose or upgrade an install; and to answer questions about what SelfAuth supports, its security and its limits.
license: MIT
compatibility: Node.js >= 22.18 for the CLI. Backends - Express 5 or Fastify 5 + TypeScript >= 5.7 (new and existing projects), Next.js 16, Gin (Go 1.26+) and Flask (Python 3.11+) (new projects). Databases - PostgreSQL, MySQL, SQLite, MongoDB or in-memory. Frontends - Vue, React or Next.js. Needs the SelfAuth CLI (npx @selfauth/cli).
metadata:
  version: "0.23.6"
  spec: "0.1"
---

# SelfAuth

SelfAuth generates authentication code **into the project**. The developer owns that code, and
nothing calls SelfAuth at runtime. The generated code is the reference implementation that passes
the SelfAuth conformance suite. Your job is to drive the CLI, wire the result into the
application, and prove it works with the validation script.

`<skill>` below means the directory this file is in. `selfauth` means the CLI: `npx @selfauth/cli`,
or `node $SELFAUTH_CLI` when that variable points at a local build. The scripts in
`<skill>/scripts/` find it for you.

## Answering questions

People also ask about SelfAuth without wanting a change: what it supports, how sessions or CSRF
work, whether it is production ready, how to deploy it. Answer from this skill's files, not from memory.

1. Start at [questions](references/questions.md). It maps common questions to a short answer and
   the file with the detail. Read only that file.
2. Use the specification for behaviour and security claims, and cite the requirement ID (for
   example `SEC-CSRF-004`). The user guides under
   [references/guides/](references/guides/api/README.md) cover usage, database, deployment,
   customization and limits. When a guide and a spec disagree, the spec wins: say so.
3. Separate **supported now**, **planned** and **not supported**
   ([framework-support](references/framework-support.md)). For anything the files don't cover,
   say it isn't documented.
4. Questions about the developer's own project ("will this work with my app?") need evidence: run
   `detect-project.ts` first and answer from its report.
5. Be exact about trust. Express, Fastify and Next.js on PostgreSQL are self-assessed at the
   production-profile level, and **no independent security audit has been done**. Qualify any
   claim that SelfAuth is "secure", "audited" or "production-grade" with that.
6. A question is not a request for a change. Describe what would happen and offer the plan
   (step 6); change nothing until they ask.

## Rules

1. **Never hand-write security code.** Generate it with the CLI. Security code covers password
   hashing, session or token generation, cookies, CSRF, rate limiting, JWTs and permission
   checks. When the CLI can't generate it, say so and stop.
2. **Never invent adapters.** Use only what `selfauth list` reports
   ([framework-support](references/framework-support.md)). For NestJS, Django, Remix or any other
   unsupported stack, stop and report it.
3. **Never bypass the CLI.** `init`, `add`, `add-frontend` and `upgrade` write every SelfAuth
   file. Run them rather than copying files from the SelfAuth repository. The one manual path is
   merging SelfAuth's Prisma models into an existing schema: the developer does it with you, as a
   reviewed migration.
4. **Never replace or remove existing authentication without approval.** When detection finds
   some, show the developer the evidence and ask before running anything. Pass
   `--allow-existing-auth` only after they say yes.
5. **Never run destructive migrations without explicit approval.** Show the `selfauth db plan`
   output, and pass `--approve-destructive` only after the developer approves those exact
   findings in this conversation. Apply migrations through `selfauth db migrate`; never run
   `prisma migrate reset`, `prisma db push --accept-data-loss` or `prisma migrate dev` against a
   database you did not create.
6. **Never expose secrets.** Keep `.env`, `DATABASE_URL`, `SELFAUTH_CSRF_SECRET`,
   `SELFAUTH_TOKEN_SIGNING_KEY`, passwords and tokens out of output, logs, commits, files and
   chat. Put variable names only in `.env.example`.
7. **Never claim completion without passing validation.** "Done" means
   `<skill>/scripts/validate-auth.ts` printed `RESULT: PASS`. Report every `SKIPPED` check as not
   verified.
8. **Report what is manual or unsupported.** That includes the email provider, the production
   database, deployment, and every step the CLI printed.
9. **Configure; keep the generated core as generated.** Change behaviour through the config file
   (`selfauth.config.ts`, or `selfauth.config.json` for Gin and Flask), which is checked against
   the spec's bounds. Edit the core (`src/auth/**`, `internal/auth/`, `app/auth/`; see
   [backends](references/backends.md)) only when the developer asks.
10. **Cookies for browsers, tokens only for other clients.** The generated Vue, React and Next.js
    frontends use the session cookie, and keep it: no bearer tokens or `localStorage` in a browser
    app. Turn on the token profile (`--tokens`) only when a native app (iOS, Android, desktop,
    command line) or another service calls the API. A service that checks tokens itself uses the
    published keys (`GET /auth/.well-known/jwks.json`, in
    [guides/api/http.md](references/guides/api/http.md)), and accepts a token until it expires,
    even after sign-out.

## Workflow

### 1. Inspect the project

```bash
node <skill>/scripts/detect-project.ts <project-dir>
```

The script runs `selfauth detect --json` and summarises it. Read the whole summary: the stack,
database clients, existing auth packages, the file:line **auth signals** in the application's own
code, the `recommendation`, and the blockers for each command. This step is done when you know the
recommendation and every blocker.

### 2. Choose the path from the recommendation

| `recommendation` | Meaning | Do |
| --- | --- | --- |
| `init` | No `package.json`: a new project | `selfauth init <dir> --backend express\|fastify\|next\|gin\|flask` (default `express`; step 6) |
| `add` | An existing Express or Fastify + TypeScript project | `selfauth add`, with the `--src` detect reports (step 6) |
| `add-frontend` | An existing Vue or React app | `selfauth add-frontend` ([layouts](references/project-layouts.md)) |
| `workspace` | A monorepo root | Detect each package, then `add` or `add-frontend` in each ([layouts](references/project-layouts.md)) |
| `upgrade` | SelfAuth is already installed | To add routes or permissions, go to step 7. To update SelfAuth, [maintain it](#maintaining-an-existing-installation) |
| `unsupported` | No generator applies | Stop. Report `reason` and the blockers, and suggest only what [framework-support](references/framework-support.md) lists |

### 3. Handle existing authentication

When `existingAuth` or `authSignals` isn't empty, list the packages and each `file:line` for the
developer. Explain that SelfAuth adds its own `/auth` routes and sessions next to theirs, and
leaves theirs in place. Then ask how to proceed. Their auth code stays as it is unless they ask
for a change. Migrating users and passwords is a manual task: SelfAuth has no importer.

### 4. Read what the task needs

- Wiring, files and what you may edit: [architecture](references/architecture.md), and
  [backends](references/backends.md) for the project's backend.
- Login, registration, sessions, verification and reset:
  [authentication-spec](references/authentication-spec.md).
- Roles, permissions and ownership checks: [authorization-spec](references/authorization-spec.md).
- Cookies, CSRF, rate limits, secrets and enumeration:
  [security-rules](references/security-rules.md).
- Changing the config file: [configuration](references/configuration.md).
- Any database change: [migration-rules](references/migration-rules.md).
- A folder other than `src/`, a monorepo, a frontend elsewhere, or a blocker from `add`:
  [project layouts](references/project-layouts.md).
- Usage, customization, deployment, upgrading and limits: the guides in
  [references/guides/](references/guides/existing-projects.md); [questions](references/questions.md)
  says which one.

Requirement IDs such as `SEC-CSRF-004` are stable. Cite them when you explain a behaviour or a
refusal.

### 5. Clear the blockers

For `add`, the `options` from detection list the blockers for each database, and
`tsconfigChanges` lists compiler options to add ([project layouts](references/project-layouts.md)
explains each). For `init` with Gin or Flask, check that Go 1.26+ or Python 3.11+ is installed.
Fixing a blocker means editing the developer's files, so it goes into the plan they approve in
step 6.

### 6. Present the plan, then run the CLI

Run the command with `--dry-run` first, and show the developer:

- the files the CLI will create (it never overwrites existing files);
- the edits *you* will make to their files: server wiring, `tsconfig.json`, `.gitignore`, routes
  to protect;
- the permissions you will declare (`--permissions orders.view,orders.create`), derived from their
  domain. `--permissions` only declares them: grant them to roles under `authorization.roles` in
  the config file, then run the seed;
- `--tokens`, only when mobile apps or other services will call the API. The developer then
  creates the signing key with `npx selfauth keys generate >> .env`, so the secret never passes
  through you;
- what stays manual.

Wait for approval. Then run it for real with `--yes`:

```bash
# new project
selfauth init my-app --backend express --database postgresql --frontend react --permissions orders.view,orders.create --yes
# existing Express or Fastify project (writes under <src>/selfauth/ only; --src if detect says so)
selfauth add --database memory --permissions orders.view --yes --install
# existing Vue or React app, in its own folder
selfauth add-frontend --yes
```

`add` prints the remaining steps under *Finish the integration*. Do each one, and keep the list
for your report.

### 7. Integrate with the application

[backends](references/backends.md) has the wiring, the route guards and the ownership policy for
each backend. On every backend:

- Protect each route with a guard: a signed-in user, a permission, or a resource the user owns.
  Declare each permission under `authorization.permissions` and grant it to roles.
- Load resources on the server for ownership checks (AUTHZ-RES-003). A button hidden in the
  frontend is a UX hint, so the route checks too (AUTHZ-CORE-004).
- Browsers send `X-SelfAuth-CSRF: 1` on every POST, PUT, PATCH and DELETE, including the
  application's existing fetch calls, because CSRF protection covers the whole app (SEC-CSRF-004).
- Email needs a real provider before production. It stays a manual item unless the developer
  names a provider; then follow "How do I send real emails?" in
  [questions](references/questions.md), and read the key from the environment.

### 8. Validate

```bash
node <skill>/scripts/validate-auth.ts <project-dir>
# with the server running, also probe the live routes:
node <skill>/scripts/validate-auth.ts <project-dir> --url http://localhost:3000 --protected /api/orders
```

The script runs `selfauth validate` and `selfauth doctor`, then the project's own typecheck, tests
and build. With `--url`, it also checks that the auth routes, CSRF protection and the protected
routes you name refuse anonymous requests. When something fails, fix the cause and run it again;
the generated security code and the config's security settings stay as they are.

With a database, also run `selfauth db plan` and `selfauth db migrate`, then the seed, so the roles
exist ([backends](references/backends.md) has each backend's seed command).

### 9. Report

Use this shape, and report each check as it came out. Anything short of `RESULT: PASS` is
incomplete.

```markdown
## SelfAuth integration — <project>
**Status:** complete | incomplete (<why>)
**Command run:** `selfauth add --database memory --yes --install`
**Your files I changed:** src/server.ts (wiring, 2 lines), tsconfig.json (2 options), …
**Verified:** validate-auth RESULT: PASS — validate ✓, doctor ✓ (2 warnings), typecheck ✓, tests ✓ (41), live probes ✓
**Not verified:** <every SKIPPED check, and why>
**Manual steps left:** email provider in src/selfauth/email/mailer.ts; DATABASE_URL in production; …
**Warnings from doctor:** …
**Not supported / not done:** …
```

## Maintaining an existing installation

1. `selfauth doctor` checks the configuration and production readiness: its errors block, and you
   report its warnings. `selfauth validate` checks the config file, the generated files the
   developer changed, and the database schema.
2. `selfauth diff`, then `selfauth upgrade`. Files the developer never edited are updated. An
   edited file gets a `<file>.selfauth-new` proposal next to it: merge it with the developer, then
   delete it.
3. When `upgrade` reports an older layout, follow
   [guides/upgrading.md](references/guides/upgrading.md): the developer commits first, then
   `selfauth upgrade --reorganize --dry-run`, then `--reorganize`.

## Examples

- [New full-stack project](examples/new-project.md)
- [New Gin or Flask project](examples/new-gin-or-flask-project.md)
- [Existing Express app with existing auth](examples/existing-express-app.md)
- [Unsupported stack](examples/unsupported-stack.md)
