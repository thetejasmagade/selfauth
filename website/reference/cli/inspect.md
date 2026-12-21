---
title: selfauth detect, list, doctor and validate
description: The read-only commands. detect recommends the right command for a folder, list shows the supported integrations, doctor checks production readiness and validate checks the configuration and generated files. With real output and every check.
keywords: [selfauth doctor, selfauth validate, selfauth detect, selfauth list, health check, production readiness, ci]
---

# `detect`, `list`, `doctor`, `validate`

These commands only read. Each one takes `--json` for scripts and coding agents.

## `selfauth detect`

```text
selfauth detect [dir] [--json]
```

Looks at a folder and recommends a SelfAuth command. It reports the framework, TypeScript and ESM, the package manager, the database client, any existing authentication (packages and code), where `add` would write, and the packages of a monorepo.

In an Express project without SelfAuth, it recommends `add` and lists what each database option would need:

```text
SelfAuth detect → /home/you/shop-api
  • package.json: yes, framework: express, TypeScript: yes, ESM: yes, package manager: unknown
  • database: none found
  • source folder: src (Express app created in src/server.ts)

Recommendation: add — Existing Express project: `selfauth add` writes new files under src/selfauth/ only.
  ✓ selfauth add --database memory
      • tsconfig compilerOptions to add: {"allowImportingTsExtensions":true,"rewriteRelativeImportExtensions":true}
  ✓ selfauth add --database postgresql
      • tsconfig compilerOptions to add: {"allowImportingTsExtensions":true,"rewriteRelativeImportExtensions":true}
  …
```

In a project that already has SelfAuth:

```text
SelfAuth detect → /home/you/my-app
  • package.json: yes, framework: express, TypeScript: yes, ESM: yes, package manager: unknown
  • database: none found
  • source folder: src (Express app created in src/app.ts)

Recommendation: upgrade — SelfAuth is already installed (selfauth.manifest.json): check it with doctor/validate, update it with diff/upgrade.
  ✓ selfauth doctor
  ✓ selfauth diff
```

At the root of a monorepo it lists the packages instead: see [Monorepos](./add#monorepos). The package manager reads `unknown` until a lockfile exists. `--json` holds the same information, with fields such as `project.framework`, `project.existingAuth`, `authSignals`, `layout`, `workspaces`, `recommendation` and `options`.

## `selfauth list`

```text
selfauth list [--json]
```

Lists the supported backends, databases and frontends. The output of 0.23.3:

```text
Supported integrations (selfauth init):

  Backend    express          Express 5 + TypeScript (reference implementation, 90/90 conformance cases)
             fastify          Fastify 5 + TypeScript (90/90 conformance cases, production profile on PostgreSQL; `selfauth init --backend fastify`)
             gin              Gin (Go): a Go port of the core, 90/90 conformance cases on every database; new projects, with or without a Vue or React frontend (`selfauth init --backend gin`)
             flask            Flask (Python): a Python port of the core, 90/90 conformance cases on every database; new projects, with or without a Vue or React frontend (`selfauth init --backend flask`)
             next             Next.js 16 (App Router route handlers): its own API in the same app, 90/90 conformance cases, production profile on PostgreSQL; new projects, as the API alone, with its own pages (`--frontend next`) or with a Vue or React frontend (`selfauth init --backend next`)
  Database   postgresql       PostgreSQL via Prisma 7, or pgx (Gin) / psycopg (Flask) (migrations reviewed with `selfauth db plan`)
             mysql            MySQL 8 via Prisma 7, or database/sql (Gin) / PyMySQL (Flask) (derived from the PostgreSQL reference; 90/90 conformance cases, authorization level)
             mongodb          MongoDB 6+ via Mongoose 9, or the official driver for Gin and Flask (its own store, not derived from SQL; authorization level; indexes via `selfauth db migrate`)
             sqlite           SQLite via Prisma 7, or database/sql (Gin) / sqlite3 (Flask): one file on one host, no server to run (derived from the PostgreSQL reference; 90/90 conformance cases, authorization level)
             memory           In-memory store for trying SelfAuth out (not for production)
  Frontend   none             API only
             vue              Vue 3 + Vite in client/ (reference frontend, browser-tested); `selfauth add-frontend` adds the auth module to an existing app
             react            React + Vite in client/ (reference frontend, browser-tested); `selfauth add-frontend` adds the auth module to an existing app
             next             Next.js 16 (App Router): the pages and the API in one app with `--backend next`, or a Next.js app in client/ for Express, Fastify, Gin or Flask (reference frontend, browser-tested); new projects only

Existing Express or Fastify + TypeScript projects: `selfauth add` (new files only, ADR 0019).
Every backend works with every database and every frontend. Gin, Flask and Next.js are for new projects only (`add` does not apply to Go, Python or Next.js).
Planned, not available yet: Prisma schema merging for `selfauth add`.
```

## `selfauth doctor`

```text
selfauth doctor [dir] [--json]
```

Checks the configuration and production readiness of a SelfAuth project. Run it before every deployment.

A new Express project on the in-memory store:

```text
SelfAuth doctor → /home/you/my-app
  ⚠ in-memory store: data is lost on restart; use PostgreSQL, MySQL, SQLite or MongoDB in production
  ⚠ no email provider yet: implement createMailer() in src/email/mailer.ts before production
  • no .env yet (copy .env.example)
  • templates 0.23.3, spec 0.1, database memory

0 error(s), 2 warning(s).
```

An error sets the exit code to `1`:

```text
SelfAuth doctor → /home/you/my-app
  ✗ config authentication.password.minLength: Too small: expected number to be >=8
  ⚠ no email provider yet: implement createMailer() in src/email/mailer.ts before production
  • no .env yet (copy .env.example)
  • you changed 1 generated file(s): src/config/selfauth.config.ts
  • templates 0.23.3, spec 0.1, database memory

1 error(s), 1 warning(s).
```

The checks:

| Level | Check |
| --- | --- |
| Error | Node.js is older than 22.18 |
| Error | `selfauth.manifest.json` is missing or invalid |
| Error | The configuration is invalid (the same check as `validate`) |
| Error | `.env` is not ignored by git |
| Error | `.env` exists without `SELFAUTH_APP_BASE_URL` |
| Error | [Access tokens](/reference/access-tokens) are on, and `SELFAUTH_TOKEN_SIGNING_KEY` is missing from `.env` and the environment, isn't a private key, doesn't match `tokens.algorithm`, or is weaker than P-256, Ed25519 or 2048-bit RSA |
| Error | `SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS` is invalid, or the same key as the current one |
| Error | `tokens.issuer` is an `http://` address while `NODE_ENV` or `APP_ENV` is `production`. In development this is a note |
| Warning | `registration.revealExistingEmail` or `registration.signInAfterRegistration` is on |
| Warning | `emailVerification.mode` isn't `required` |
| Warning | `sessions.cookie.secure` is `false`, or `sessions.cookie.sameSite` is `none` |
| Warning | Next.js with `http.trustProxy` set to `false`: the per-address rate limits share one bucket, and the server refuses to start in production |
| Warning | The in-memory store is configured |
| Warning | `http.csrf.mode` is `token` and `SELFAUTH_CSRF_SECRET` isn't set in `.env` |
| Warning | The mailer still refuses to send ("no email provider configured") |
| Warning | `.env` has no `DATABASE_URL` (projects with a database) |
| Warning | A generated file was deleted |
| Note | `.env` doesn't exist yet; which generated files you changed; the template, spec and database |

## `selfauth validate`

```text
selfauth validate [dir] [--json]
```

Checks that the project hangs together: the configuration, which generated files you changed, and, for Prisma projects, that the Prisma schema matches the ownership manifest. It exits with `1` when it finds a problem, so it suits CI.

```text
SelfAuth validate → /home/you/my-app
  ✓ selfauth configuration is valid
  ✓ 34 generated file(s) unchanged

All checks passed.
```

A configuration problem names the key:

```text
SelfAuth validate → /home/you/my-app
  ✓ 33 generated file(s) unchanged
  ✗ config authentication.password.minLength: Too small: expected number to be >=8
  • changed by you (kept, never overwritten): src/config/selfauth.config.ts

1 problem(s).
```

In a full-stack project before `npm install`, the schema can't be checked yet, and `validate` says so:

```text
  ✓ server: selfauth configuration is valid
  ✓ server: 40 generated file(s) unchanged
  ✓ client: 24 generated file(s) unchanged
  ✗ server: Prisma is not installed, so the database schema was not validated (run `npm install`)

1 problem(s).
```
