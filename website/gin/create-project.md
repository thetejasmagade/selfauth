---
title: "1. Create your project"
description: Generate a Gin (Go) project with SelfAuth, load its settings into your terminal, create the database and seed the roles.
keywords: [selfauth init, gin, go, create project, sqlite, go run, db migrate, seed]
---

# 1. Create your project

In this chapter you generate the project, load its settings into your terminal and create its database. At the end, `selfauth validate` confirms that everything is in place.

## Generate it

Open a terminal in the folder where you keep your projects and run:

```bash
npx selfauth@latest init notes-app --backend gin --database sqlite --frontend none
```

`notes-app` names the new folder. It's also the Go module name, so your imports read `notes-app/internal/...`. For a module path like `github.com/you/notes-app`, add `--module github.com/you/notes-app`. SelfAuth lists the files as it writes them and finishes with:

```text
  ✓ Created 58 files and selfauth.manifest.json
```

Leave out the options and `npx selfauth@latest init notes-app` asks the same questions one at a time.

::: details Using PostgreSQL, MySQL or MongoDB instead?
Change `--database`:

```bash
npx selfauth@latest init notes-app --backend gin --database postgresql --frontend none
```

The values are `postgresql`, `mysql`, `sqlite`, `mongodb` and `memory`. Create an empty database first. In the next step you put its address in `.env`.
:::

::: details Want React or Vue pages too?
Use `--frontend react` or `--frontend vue`. The project then has two folders: `server/` holds the Go code and `client/` holds the pages. Every Go file this guide mentions sits inside `server/`, so `internal/routes/routes.go` becomes `server/internal/routes/routes.go`, and you run `go` commands inside `server/`. [Chapter 9](./frontend-page) explains the rest. To try the pages in a browser, see [Open the frontend and try it](./try-the-frontend).
:::

## Your settings

```bash
cd notes-app
```

Create your settings file by copying the example:

::: code-group

```bash [macOS / Linux]
cp .env.example .env
```

```powershell [Windows PowerShell]
Copy-Item .env.example .env
```

:::

`.env` holds the settings that differ between your computer and production: the port, your frontend's address and the database address. For SQLite it already points at a file called `app.db`, so you can leave it as it is.

::: details The DATABASE_URL for other databases
Open `.env` and set `DATABASE_URL` to your database:

```ini
# PostgreSQL
DATABASE_URL=postgresql://postgres:secret@localhost:5432/notes
# MySQL
DATABASE_URL=mysql://root:secret@localhost:3306/notes
# MongoDB
DATABASE_URL=mongodb://localhost:27017/notes
```
:::

### Load them into your terminal

The Go server reads its settings from the environment and doesn't open `.env` by itself, unlike the Node backends. So load the file into your terminal:

::: code-group

```bash [macOS / Linux]
set -a; source .env; set +a
```

```powershell [Windows PowerShell]
Get-Content .env | Where-Object { $_ -match '^[A-Z_]+=' } | ForEach-Object { $k, $v = $_ -split '=', 2; Set-Item "env:$k" $v }
```

:::

Do this once in every new terminal window. The `npx selfauth db` commands find `.env` by themselves, but `go run` doesn't. If a command later says `DATABASE_URL is required`, this is the step you missed.

## Create the database

A *migration* is a file of SQL that changes the database, and the project comes with two in `db/migrations/`: one creates SelfAuth's tables (users, sessions, roles and so on), and the other adds the tables for access tokens. Look at them first:

```bash
npx selfauth db plan
```

```text
Pending migrations (2):
  • 20261116085533_selfauth_init  (db/migrations/20261116085533_selfauth_init/migration.sql)
  • 20261210065756_selfauth_tokens  (db/migrations/20261210065756_selfauth_tokens/migration.sql)
  ✓ Nothing here loses data or touches SelfAuth's tables.
```

The first time, Go downloads the project's dependencies before this output, with a line per package (`go: downloading …`). If your Go is older than the version in `go.mod`, it downloads that version of Go as well. After that it's quick.

`plan` reads each migration and tells you whether it would lose data. These two wouldn't, so apply them:

```bash
npx selfauth db migrate
```

```text
Pending migrations (2):
  • 20261116085533_selfauth_init  (db/migrations/20261116085533_selfauth_init/migration.sql)
  • 20261210065756_selfauth_tokens  (db/migrations/20261210065756_selfauth_tokens/migration.sql)
  ✓ Nothing here loses data or touches SelfAuth's tables.
Applied: [20261116085533_selfauth_init 20261210065756_selfauth_tokens]
  ✓ Migrations applied.
```

Then write the roles from your configuration into the database:

```bash
go run ./cmd/seed
```

```text
Synchronized roles: [admin user]
```

::: tip MongoDB
MongoDB has no SQL migrations. `npx selfauth db migrate` creates the indexes SelfAuth needs instead, such as the one that keeps emails unique, and lists them after `Applied:`. The commands stay the same.
:::

## Email in development

SelfAuth sends two kinds of email: a link to verify an address after sign-up, and a link to reset a password. You don't need an email provider to follow this guide. In development, SelfAuth prints each email in the terminal where the server runs, one-time link included, and you open the link yourself. You'll see this in the next chapter.

Production needs a real provider, and the server refuses to start there without one. [Chapter 11](./production#_1-send-real-email) sets one up, and [Send real email](/email/) covers each provider.

## Check it worked

```bash
npx selfauth validate
```

```text
  ✓ selfauth configuration is valid
  ✓ 57 generated file(s) unchanged

All checks passed.
```

You now have a Go API with sign-up and sign-in. In the next chapter you start it and try it.

## If something went wrong

- **`npm warn exec The following package was not found and will be installed: selfauth@…`** The first `npx selfauth` inside the project downloads the CLI once. That's expected.
- **`DATABASE_URL is required`** from `go run`. Load `.env` into your terminal (above), in this terminal window.
- **`DATABASE_URL is not set, so there is no database to connect to.`** from `npx selfauth db`. You skipped copying `.env.example` to `.env`, or ran the command outside the `notes-app` folder.
- **`go: command not found`.** Go isn't installed, or isn't on your `PATH`. Open a new terminal after installing it.
- **`connection refused`** (PostgreSQL, MySQL, MongoDB). The database isn't running, or the address, user or password in `DATABASE_URL` is wrong.

Next: [Run it and sign in](./run-and-sign-in)
