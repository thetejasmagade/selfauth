---
title: selfauth db
description: Review and apply database migrations with the project's own tool. status, plan, migrate, validate, rollback and generate for Prisma, MongoDB, Gin and Flask projects, every finding the review reports, with real output.
keywords: [selfauth db, migrate, prisma migrate, db plan, db status, approve-destructive, rollback, db generate, mongodb indexes, findings]
---

# `selfauth db`

Runs your project's own migration tool with a safety review on top. That tool is Prisma Migrate for Express, Fastify and Next.js on PostgreSQL, MySQL and SQLite, the index script for MongoDB, the Go runner for Gin and the Python runner for Flask. SelfAuth never migrates when the server starts.

```text
selfauth db <command> [--dir <dir>]
```

`--dir` is the project folder, and defaults to the current one. The commands read `DATABASE_URL` from the environment, or else from the project's `.env`. At the root of a full-stack project they use `server/` and `server/.env`.

## Commands

| Command | What it does |
| --- | --- |
| `status` | Lists applied and pending migrations |
| `plan` | Reviews the pending migrations for changes that lose data and for changes to SelfAuth's own tables. Changes nothing |
| `migrate [--approve-destructive]` | Reviews, then applies the pending migrations. With findings it refuses, unless you pass `--approve-destructive` |
| `validate` | Checks the Prisma schema against the ownership manifest |
| `rollback` | Explains how to undo a migration. There are no automatic down migrations |
| `generate <name>` | Writes a new migration from your changes to `schema.prisma`, without applying it (Prisma projects) |

## Output

On a new Express project on PostgreSQL:

```bash
npx selfauth db status
```

```text
  • Pending: 20261116085533_selfauth_init, 20261210065756_selfauth_tokens  Failed: —
```

```bash
npx selfauth db plan
```

```text
Pending migrations (2):
  • 20261116085533_selfauth_init  (prisma/migrations/20261116085533_selfauth_init/migration.sql)
  • 20261210065756_selfauth_tokens  (prisma/migrations/20261210065756_selfauth_tokens/migration.sql)
  ✓ Nothing here loses data or touches SelfAuth's tables.
```

```bash
npx selfauth db migrate
```

```text
Pending migrations (2):
  • 20261116085533_selfauth_init  (prisma/migrations/20261116085533_selfauth_init/migration.sql)
  • 20261210065756_selfauth_tokens  (prisma/migrations/20261210065756_selfauth_tokens/migration.sql)
  ✓ Nothing here loses data or touches SelfAuth's tables.
  ✓ Migrations applied.
```

After that, `status` and `validate` say:

```text
  ✓ Database is up to date.
  ✓ Schema and ownership manifest are valid.
```

```bash
npx selfauth db rollback
```

```text
  • Prisma Migrate has no automatic down migrations. Restore from a backup taken before migrating, or write a new forward migration that reverts the change. To recover a failed migration, fix the database and run `prisma migrate resolve --rolled-back <name>`.
```

### `generate`

Add a model to `prisma/schema.prisma`, then:

```bash
npx selfauth db generate add_notes
```

```text
  ✓ Created prisma/migrations/20261221140230_add_notes/migration.sql; review it, then run `selfauth db plan`.
```

`generate` compares your development database with `schema.prisma`, and writes what Prisma's `migrate diff` produces. It never asks a question, even for a change that loses data, because `plan` flags that change for you to approve. The rules:

- With no schema changes it prints `• No schema changes.` and writes nothing.
- With migrations still pending it refuses, so a new migration never repeats them:

  ```text
    ✗ apply the pending migrations first (`selfauth db migrate`), then generate: 20261221140230_add_notes
  ```

- The folder name starts with the UTC time, and always sorts after the newest migration.

## By project

| Project | `status` | `plan` | `migrate` | `generate` |
| --- | --- | --- | --- | --- |
| Express, Fastify, Next.js on PostgreSQL, MySQL, SQLite | `prisma migrate status` | Reviews the SQL in `prisma/migrations/` | Reviews, then `prisma migrate deploy` | Writes a migration from `prisma migrate diff` |
| Express, Fastify, Next.js on MongoDB | Lists the indexes it would create | The same | Creates missing indexes, and never drops one | Explains that MongoDB needs only `migrate` |
| Gin on PostgreSQL, MySQL, SQLite | `go run ./cmd/migrate status` | Reviews the SQL in `db/migrations/` | Reviews, then `go run ./cmd/migrate up` | Explains how to add a migration by hand |
| Flask on PostgreSQL, MySQL, SQLite | `python -m app.cmd.migrate status` | Reviews the SQL in `db/migrations/` | Reviews, then `python -m app.cmd.migrate up` | Explains how to add a migration by hand |
| Gin and Flask on MongoDB | The migrate command's `status`, which prints `applied: []` and `pending: []` | The same, plus a note that `migrate` creates the indexes | The migrate command creates missing indexes | Prints the same hint as for SQL; there's nothing to generate |
| In-memory | – | – | – | – |

On MongoDB with Express, Fastify or Next.js, `plan` lists each index:

```text
would create on auth_users: {"emailNormalized":1}
would create on auth_users: {"roles.name":1}
would create on auth_sessions: {"tokenHash":1}
…
```

and `migrate` creates them:

```text
Created indexes on: auth_users, auth_sessions, auth_one_time_tokens, auth_refresh_tokens, auth_security_events
```

After that, `status` says `Nothing to do: every index exists.` `validate`, `rollback` and `generate` explain why they don't apply to MongoDB.

For Gin and Flask, `generate` prints what to do instead:

```text
  • Add a new directory under db/migrations/ with a migration.sql file, then run `selfauth db migrate`.
```

For Flask, the commands run Python from the project's `.venv` folder if there is one, and otherwise the `python3` on your `PATH`.

A project on the in-memory store has no database to migrate:

```text
  ✗ database commands need a database: this project uses 'memory'.
```

## The safety review

`plan` and `migrate` read the SQL of each pending migration and report findings. `migrate` applies nothing while there are findings, unless you pass `--approve-destructive`. What counts as a finding depends on what the statement does, and whose migration it is.

**Your own migrations** can do what they like to your own tables, as long as nothing is lost. Creating a table, adding a column or adding an index goes straight through. These are findings:

| Finding | Severity | Example | Printed meaning |
| --- | --- | --- | --- |
| `drop_table` | destructive | `DROP TABLE` | deletes a table and its rows (SQLite does this to rebuild a table when a column is dropped: check the SQL copies the data first) |
| `drop_column` | destructive | `ALTER TABLE … DROP COLUMN` | deletes a column and the data in it |
| `drop_type`, `drop_schema` | destructive | `DROP TYPE`, `DROP SCHEMA` | deletes a database type / deletes a whole schema or database |
| `truncate`, `delete` | destructive | `TRUNCATE`, `DELETE FROM` | empties a table / deletes rows |
| `alter_column_type` | risky | changing a column's type | changes a column's type; existing values may not convert |
| `set_not_null` | risky | `SET NOT NULL` | makes a column required; it fails if any row is empty there |
| `rename` | risky | `RENAME` | renames something; code and data that use the old name break |
| `drop_constraint`, `drop_index` | risky | `DROP CONSTRAINT`, `DROP INDEX` | removes a rule the database was enforcing / removes an index; queries may get slower |
| `selfauth_table` | destructive | any statement on a table SelfAuth owns (`auth_…`, listed under `ownedResources` in `selfauth.manifest.json`) | changes a table SelfAuth owns (auth_…); that can break `selfauth upgrade` |
| `already_exists` | destructive | creating a table that's already in the database | creates something that is already in the database |

The data-loss findings apply to every table, yours and SelfAuth's. An `already_exists` finding blocks `migrate` even with `--approve-destructive`, because the database and the migration history disagree. `plan` then ends with `✗ Blocked: objects already exist in the database. Nothing will be applied.`, and you have to resolve the conflict first.

**SelfAuth's own migrations**, the ones listed under `ownedResources.migrations` in the manifest (such as those an upgrade adds), follow the opposite rule. They may change only SelfAuth's tables. One that touches any other table is reported as `not_owned` ("a SelfAuth migration changes a table SelfAuth does not own"). So a release can't quietly alter your `notes` or `orders` tables.

Each finding names the migration and the line:

```text
Changes that need explicit approval:
  ⚠ [destructive] selfauth_table auth_users — 20261218143229_user_nickname:1
      changes a table SelfAuth owns (auth_…); that can break `selfauth upgrade`
```

and a plain `migrate` then stops with exit code 1:

```text
  ✗ plan contains destructive or non-owned changes; review the findings and approve explicitly
```

Each guide's "Change a table later" chapter walks through a finding and its approval, for example [Express](/express/change-a-table) or [Gin](/gin/change-a-table).

## Rules

- Read the SQL before you apply it, and take a backup before migrating production.
- Run migrations as a deploy step, not when the app starts.
- There are no down migrations. Restore a backup, or write a new migration that reverses the change.
- A database that already has tables but no Prisma migration history fails with `P3005`. `migrate` then explains how to baseline it: create a migration for the existing schema, mark it applied with `prisma migrate resolve --applied <name>`, and migrate again. Mark a migration applied only if its tables exist.

## Troubleshooting

`✗ DATABASE_URL is not set, so there is no database to connect to.` lists where it looked:

```text
  ✗ DATABASE_URL is not set, so there is no database to connect to.
  environment variable:  not set
  /home/you/my-app/server/.env:  missing
  • Add a line like DATABASE_URL=postgresql://user:password@localhost:5432/app to /home/you/my-app/server/.env (and save the file), or set the variable in your shell.
```

[Troubleshooting](/help/troubleshooting#database-url-is-not-set) also covers special characters in passwords and pooled databases such as Supabase.
