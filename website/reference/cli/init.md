---
title: selfauth init
description: Create a new SelfAuth project. Every option of selfauth init with its default, the questions the wizard asks, examples for each backend, database and frontend, the real output and the errors.
keywords: [selfauth init, create project, --backend, --database, --frontend, --permissions, --module, --tokens, --dry-run, wizard]
---

# `selfauth init`

Creates a new project in a folder.

```text
selfauth init [dir] [options]
```

The folder can be empty or not exist yet. It can't already hold a SelfAuth project, a `package.json`, a `go.mod`, a `pyproject.toml` or a `requirements.txt`. For an existing Express or Fastify project, use [`add`](./add).

## Options

| Option | Values | Default | Meaning |
| --- | --- | --- | --- |
| `[dir]` | a folder name | asked; `.` with `--yes` | Where to create the project. The folder name becomes the project name |
| `--backend <framework>` | `express`, `fastify`, `next`, `gin`, `flask` | `express` | The web framework. `next` is Next.js, with the API as route handlers |
| `--database <db>` | `postgresql`, `mysql`, `sqlite`, `mongodb`, `memory` | `postgresql` | The data store. Every backend supports every database |
| `--frontend <fw>` | `none`, `vue`, `react`, `next` | `none` | A frontend in `client/`, with the backend in `server/`. `--backend next --frontend next` is one Next.js app with the pages and the API together, and no `client/` |
| `--permissions <list>` | comma-separated, such as `orders.view,orders.create` | none | Declares your permissions in the configuration. No role gets them until you add them: see [Add permissions](/express/permissions) |
| `--app-base-url <url>` | an `http://` or `https://` address | the frontend's dev server: `http://localhost:5173` for Vue and API-only projects, `http://localhost:5174` for React | The frontend address used in email links (`SELFAUTH_APP_BASE_URL` in `.env.example`) |
| `--module <path>` | a Go module path, such as `github.com/you/my-api` | the project name | Gin only. Used in `go.mod` and every import |
| `--tokens` | | off; the wizard asks, default no | Turns on [access tokens](/reference/access-tokens) for mobile apps and other services. It writes `authentication.tokens` into the configuration (issuer `http://localhost:3000`, audience the project name) and a key placeholder into `.env.example`, and the next steps include [`selfauth keys generate`](./keys) |
| `-y`, `--yes` | | | Ask nothing, and accept the plan |
| `--dry-run` | | | Print the plan and write nothing |
| `--install` | | off; the wizard asks, default yes | Run `npm install` afterwards. Gin and Flask projects without a frontend have nothing to install with npm, so the option doesn't apply |

Permission names follow the format `resource.action` in lowercase, and `auth.` is reserved for SelfAuth's own permissions.

## The questions

In a terminal, without `--yes`, `init` asks for each value you didn't pass as an option, in this order:

1. Project folder (`.` for the current folder)
2. Which backend?
3. Which database?
4. Which frontend?
5. Application permissions, comma-separated (Enter for none)
6. Will mobile apps or other services call this API? (adds JWT access tokens)
7. Where will your frontend run? (API-only projects)
8. Go module path (Gin)
9. Run npm install after creating the files? (not asked for Gin or Flask without a frontend)

Choose from a list with the arrow keys and Enter, or type the number. A bad answer is explained and the question asked again. Then `init` shows the files it will create and asks "Create these files?". Ctrl+C at any point cancels, and nothing is written.

With `--yes`, or without a terminal (CI, scripts, coding agents), `init` asks nothing and uses the defaults above for whatever you left out.

## Examples

Try SelfAuth with no database:

```bash
npx selfauth init my-app --database memory -y
```

An API on PostgreSQL with two permissions:

```bash
npx selfauth init my-api --database postgresql --permissions orders.view,orders.create -y
```

Fastify with a Vue frontend:

```bash
npx selfauth init my-app --backend fastify --database postgresql --frontend vue -y
```

A Go project with its own module path:

```bash
npx selfauth init my-api --backend gin --database postgresql --module github.com/you/my-api -y
```

A Flask API that mobile apps call with access tokens:

```bash
npx selfauth init my-api --backend flask --database postgresql --tokens -y
```

The plan, without writing anything:

```bash
npx selfauth init my-app --dry-run -y
```

```text
SelfAuth init → /home/you/my-app

Plan: create 43 files (Express + PostgreSQL/Prisma)
  + src/auth/types.ts
  …
Dry run: nothing written.
```

## Output

An Express API on the in-memory store, with the file list cut short:

```text
SelfAuth init → /home/you/my-app

Plan: create 35 files (Express + in-memory store)
  + src/auth/types.ts
  …
  ✓ Created 35 files and selfauth.manifest.json

Next steps:
  cd my-app
  npm install
  cp .env.example .env
  npm run dev

Before production: implement createMailer() in src/email/mailer.ts, then run `npx selfauth doctor`.
```

Fastify with Vue:

```text
  ✓ Created 69 files: server/ (API), client/ (vue) and a workspace root. Each package has its own selfauth.manifest.json.

Next steps:
  cd my-app
  npm install               # installs server/ and client/
  cp server/.env.example server/.env   # set DATABASE_URL
  npx selfauth db plan      # review the migration first
  npm run db:migrate && npm run db:seed
  npm run dev               # API and vue app together; open http://localhost:5173

Before production: implement createMailer() in server/src/email/mailer.ts, then run `npx selfauth doctor`.
```

Gin:

```text
  ✓ Created 57 files and selfauth.manifest.json

Next steps:
  cd my-api
  export SELFAUTH_APP_BASE_URL=http://localhost:5173   # the server reads the environment, not .env
  export DATABASE_URL=...   # see .env.example
  go run ./cmd/migrate status && go run ./cmd/migrate up   # read the migration first
  go run ./cmd/seed
  go run ./cmd/server

Before production: implement NewMailer in internal/email/mailer.go, then run `npx selfauth doctor`.
```

Flask with `--tokens`:

```text
  ✓ Created 60 files and selfauth.manifest.json

Next steps:
  cd my-api
  python3 -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
  pip install -r requirements.txt
  cp .env.example .env   # set DATABASE_URL
  npx selfauth keys generate >> .env   # the token signing key (SELFAUTH_TOKEN_SIGNING_KEY)
  python -m app.cmd.migrate status && python -m app.cmd.migrate up   # read the migration first
  python -m app.cmd.seed
  python -m app.cmd.server

Before production: implement create_mailer in app/mailer.py, then run `npx selfauth doctor`.
```

The number of files depends on the options. Before production, change `tokens.issuer` in the configuration to your API's `https://` address.

## What gets created

| You chose | You get | Guide |
| --- | --- | --- |
| Express or Fastify, no frontend | one package with `src/` at the root | [Express](/express/project-tour), [Fastify](/fastify/) |
| Express or Fastify with `--frontend` | `server/` and `client/` in one npm workspace | [Add a frontend page](/express/frontend-page) |
| Next.js, no frontend | one Next.js package, the API only | [Next.js](/next/) |
| Next.js with `--frontend next` | one Next.js package with the pages and the API | [Next.js](/next/) |
| Next.js with `--frontend vue` or `react` | `server/` (the Next.js API) and `client/` (Vite) | [Next.js](/next/) |
| any other backend with `--frontend next` | `server/` and `client/` (Next.js) | [Use the pages with another backend](/next/with-another-backend) |
| Gin | a Go module | [Gin](/gin/) |
| Flask | a Python application with `requirements.txt` | [Flask](/flask/) |

## Errors

Each one stops `init` with exit code 1, before anything is written.

| Message | Fix |
| --- | --- |
| `This directory already contains a SelfAuth project (selfauth.manifest.json).` | Use another folder, or [`upgrade`](./upgrade) |
| `This directory already has a package.json.` | Use [`selfauth add`](./add) for an Express or Fastify project, or an empty folder |
| ``This directory already has a go.mod. `selfauth init` creates new projects only.`` | Use an empty folder. The same message names a `pyproject.toml` or `requirements.txt` |
| ``Unsupported backend 'rails'. Supported: express, fastify, gin, flask, next (see `selfauth list`).`` | Use one of the listed values. `--database` and `--frontend` give the same kind of message |
| `--module is for the Gin backend (the Go module path).` | Leave `--module` out, or add `--backend gin` |
| `--module: Use a Go module path such as my-app or github.com/you/my-app (letters, numbers, . _ ~ - and /).` | Fix the module path |
| `invalid permission 'Orders View' (format: resource.action, lowercase; 'auth.' is reserved)` | Rename the permission |
| `Use an http:// or https:// address.` | Fix `--app-base-url` |
