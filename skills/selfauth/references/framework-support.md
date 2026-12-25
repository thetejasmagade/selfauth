# Framework support

This list matches `selfauth list --json`, and a test keeps the two in sync.
Anything not listed here is **unsupported**. Don't write an adapter, port the
Express code, or "adapt" the generated files to another framework. Tell the
developer instead.

## Supported

Levels are the published conformance levels (`guides/conformance*.md`). All 90
cases pass on every backend and every database.

| Kind | ID | Notes | `init` | `add` |
| --- | --- | --- | --- | --- |
| backend | `express` | Express 5 + TypeScript ≥ 5.7, ESM (`"type": "module"`), Node.js ≥ 22.18. The reference implementation. Production-profile on PostgreSQL | ✓ | ✓ |
| backend | `fastify` | Fastify 5 + TypeScript, the same core and stores as Express. Production-profile on PostgreSQL | ✓ | ✓ |
| backend | `gin` | Gin (Go), a Go port of the core. Needs Go 1.26+. Authorization level | ✓ | ✗ |
| backend | `flask` | Flask (Python), a Python port of the core. Needs Python 3.11+. Authorization level | ✓ | ✗ |
| backend | `next` | Next.js 16, App Router route handlers built with `withAuth`. API only, with `--frontend next` (one app), or with a Vue or React client. Production-profile on PostgreSQL. Set `http.trustProxy` to the number of proxies in front of it | ✓ | ✗ |
| database | `postgresql` | Prisma 7, pgx (Gin) or psycopg (Flask). Committed, reviewable migrations | ✓ | ✓ (only if the project has no Prisma schema yet) |
| database | `mysql` | MySQL 8 (or MariaDB): Prisma 7, `database/sql` (Gin) or PyMySQL (Flask). Authorization level. `DATABASE_URL=mysql://user:password@host:3306/db`; create the empty database first | ✓ | ✓ (only if the project has no Prisma schema yet) |
| database | `mongodb` | MongoDB 6+: Mongoose 9, or the official driver (Gin, Flask). Its own store, not derived from SQL. `selfauth db migrate` creates the indexes, and startup refuses to run without them. Authorization level. `DATABASE_URL=mongodb://host:27017/db` | ✓ | ✓ |
| database | `sqlite` | SQLite: Prisma 7 (`better-sqlite3`), `database/sql` (Gin) or `sqlite3` (Flask). One file on one host, so authorization level, not production. `DATABASE_URL=file:./app.db`; `selfauth db migrate` creates the file | ✓ | ✓ (only if the project has no Prisma schema yet) |
| database | `memory` | In-memory store, for trying SelfAuth out. Refuses to start with `NODE_ENV=production` | ✓ | ✓ |
| frontend | `none` | API only | ✓ | ✓ |
| frontend | `vue` | Vue 3 + Vite, in `client/`. For an existing app, `selfauth add-frontend` adds only the auth module | ✓ | ✓ (`add-frontend`) |
| frontend | `react` | React + Vite, in `client/`. For an existing app, `selfauth add-frontend` adds only the auth module | ✓ | ✓ (`add-frontend`) |
| frontend | `next` | Next.js 16 (App Router), with the same auth module, route guards and account screens. With `--backend next`, the same app as the API; with any other backend, an app in `client/` that forwards `/auth` and `/api` to it (`SELFAUTH_API_TARGET`) | ✓ | ✗ |

`selfauth add-frontend` works on Vue and React apps only, and generates no
pages: the developer builds their own with the client. Any other frontend works
if it sends cookies and the CSRF header (see
[architecture](architecture.md#frontend)); wire it by hand. Where the code lives
(a folder other than `src/`, a monorepo, a frontend in another repository) is
covered in [project layouts](project-layouts.md).

## Planned, not available yet

- Prisma schema merging for `selfauth add`. Projects that already use Prisma
  can use `--database memory` now, or copy the models from a project made with
  `selfauth init --database postgresql` by hand, with the developer, as a
  reviewed migration.

## Not supported (examples)

Koa, Hapi, NestJS, Hono, Nuxt server routes,
SvelteKit, Remix and AdonisJS, and adding SelfAuth to an existing Next.js app
(new Next.js projects are supported). Other languages: Ruby, PHP,
Java and Rust. Databases other than PostgreSQL, MySQL, SQLite and MongoDB, and ORMs
other than Prisma and Mongoose (TypeORM, Sequelize, Drizzle, Knex, MikroORM). Authentication methods: OAuth,
social login, magic links, passkeys and MFA. The specification describes some of
these as optional capabilities. The generator does not produce them yet. (JWT
access tokens for clients that aren't browsers are supported, as an optional
token profile: `selfauth init --tokens`.)

When the stack is unsupported, report:

1. what you detected (`selfauth detect`);
2. that SelfAuth has no generator for it;
3. the closest supported option, if one is realistic, such as a separate
   Express auth service. Only suggest it; never build it unasked.
