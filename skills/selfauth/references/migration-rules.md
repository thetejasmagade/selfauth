# Migration rules

SelfAuth never migrates on startup (DATA-MODEL-003). Migrations are files the developer commits and
reviews, and `selfauth db …` runs them, with safety analysis on top. The tool underneath depends on
the backend and the database:

| Project | Migrations | Tool `selfauth db` runs |
| --- | --- | --- |
| Express, Fastify, Next.js with PostgreSQL, MySQL or SQLite | `prisma/migrations/` | Prisma Migrate |
| Gin, Flask with PostgreSQL, MySQL or SQLite | plain SQL in `db/migrations/<name>/migration.sql` | `go run ./cmd/migrate`, `python -m app.cmd.migrate` |
| Any backend with MongoDB | no migrations: `selfauth db migrate` creates the indexes, and never drops one. Startup refuses to run without them | Mongoose, or the Go or Python runner |
| The in-memory store | none | nothing to run |

## Commands

| Command | What it does | Agent rule |
| --- | --- | --- |
| `selfauth db status` | Applied, pending and failed migrations | Safe to run |
| `selfauth db plan` | Pending SQL, with findings: **destructive** (drops, type changes, renames, deleted rows), **selfauth_table** (a developer migration changes an `auth_*` table), **not_owned** (a SelfAuth migration changes a table SelfAuth doesn't own), **already_exists** (creates something already in the database) | Safe. Show the findings verbatim |
| `selfauth db migrate` | Applies pending migrations. Refuses a plan with findings, and stops on already-exists | Run only after showing `db plan` |
| `selfauth db migrate --approve-destructive` | Applies despite the findings | **Only** with the developer's explicit approval of those findings, in this conversation |
| `selfauth db generate <name>` | Prisma: creates a migration from schema changes, without applying it. Gin and Flask: says to write a new `db/migrations/<name>/migration.sql` | Show the SQL afterwards |
| `selfauth db validate` | The schema against the ownership manifest | Safe |
| `selfauth db rollback` | Prints the rollback procedure. There are no automatic down migrations | Follow it with the developer |

## Guardrails

- **A new change gets a new migration.** A migration that has already been applied stays as it is.
- **Keep extra user data in the developer's own table, which refers to the user.** SelfAuth's
  tables (`auth_*`) change only through SelfAuth's migrations: a migration of your own there can
  break `selfauth upgrade`. `ownedResources` in `selfauth.manifest.json` names the tables SelfAuth
  owns. The developer's own tables can be created and extended when they ask. Dropping or
  rewriting their data needs their approval of the plan.
- **Apply through `selfauth db migrate`.** Never run `prisma migrate reset`,
  `prisma db push --accept-data-loss` or `prisma migrate dev` against a database you did not
  create: they can drop data.
- **Keep `DATABASE_URL` in `.env` or the environment.** It never goes into committed files or
  output.

## Existing databases

- **Prisma, a non-empty database that has never used Prisma Migrate (P3005).** Prisma refuses to
  apply. `db migrate` explains how to baseline it: `prisma migrate resolve --applied <migration>`,
  but only for migrations whose objects already exist. Do it with the developer, and baseline only
  migrations that were applied.
- **`selfauth add` on a project that already has a Prisma schema.** It's blocked, because schema
  merging isn't automated. Offer `--database memory`, or a manual merge with a reviewed migration.
- **Already-exists findings** (for example, a `users` table already exists). Stop. The developer
  decides whether to rename or drop their table, or to keep SelfAuth out of this database.

## Production

- Check that a recent backup exists before running `db migrate` against production.
- After migrating, run the seed ([backends](backends.md) has the command for each backend), so the
  roles in the config file exist. The server refuses to start without them.
