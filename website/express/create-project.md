---
title: "1. Create your project"
description: Generate an Express project with SelfAuth, install its dependencies, create the database and seed the roles.
keywords: [selfauth init, express, create project, sqlite, npm install, db migrate, db seed]
---

# 1. Create your project

In this chapter you generate the project, install it and create its database. At the end, `selfauth validate` confirms that everything is in place.

## Generate it

Open a terminal in the folder where you keep your projects and run:

```bash
npx selfauth@latest init notes-app --backend express --database sqlite --frontend none
```

`notes-app` names the new folder and the project. SelfAuth lists the files as it writes them and finishes with:

```text
  ✓ Created 43 files and selfauth.manifest.json
```

Leave out the options and `npx selfauth@latest init notes-app` asks the same questions one at a time.

::: details Using PostgreSQL, MySQL or MongoDB instead?
Change `--database`:

```bash
npx selfauth@latest init notes-app --backend express --database postgresql --frontend none
```

The values are `postgresql`, `mysql`, `sqlite`, `mongodb` and `memory`. Create an empty database first. In the next step you put its address in `.env`.
:::

::: details Want React or Vue pages too?
Use `--frontend react` or `--frontend vue`. The project then has two folders: `server/` holds the Express API and `client/` holds the pages. Every file this guide mentions sits inside `server/`, so `src/routes/index.ts` becomes `server/src/routes/index.ts`. Run the `npm` and `npx selfauth` commands from the top `notes-app` folder, as written. To try the pages in a browser, see [Open the generated frontend and try it](./try-the-frontend).
:::

## Install and set up the database

```bash
cd notes-app
npm install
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

Now create the tables SelfAuth needs. A *migration* is a file of SQL that changes the database, and the project comes with two: one creates SelfAuth's tables (users, sessions, roles and so on), and the other adds the tables for access tokens. Look at them first:

```bash
npx selfauth db plan
```

```text
Pending migrations (2):
  • 20261116085533_selfauth_init  (prisma/migrations/20261116085533_selfauth_init/migration.sql)
  • 20261210065756_selfauth_tokens  (prisma/migrations/20261210065756_selfauth_tokens/migration.sql)
  ✓ Nothing here loses data or touches SelfAuth's tables.
```

`plan` reads each migration and tells you whether it would lose data. These two wouldn't, so apply them:

```bash
npx selfauth db migrate
```

```text
  ✓ Migrations applied.
```

Then write the roles from your configuration into the database:

```bash
npm run db:seed
```

```text
Synchronized roles: user, admin
```

::: tip MongoDB
MongoDB has no SQL migrations. `npx selfauth db migrate` creates the indexes SelfAuth needs instead, such as the one that keeps emails unique, and `db plan` lists the ones it would create. The commands stay the same.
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
  ✓ 42 generated file(s) unchanged
  ✓ Prisma schema and ownership manifest are consistent

All checks passed.
```

You now have an Express API with sign-up and sign-in. In the next chapter you start it and try it.

## If something went wrong

- **`npm warn exec The following package was not found and will be installed: selfauth@…`** The first `npx selfauth` inside the project downloads the CLI once. That's expected.
- **`DATABASE_URL is not set`.** You skipped copying `.env.example` to `.env`, or ran the command outside the `notes-app` folder.
- **`Can't reach database server`** (PostgreSQL, MySQL). The database isn't running, or the address, user or password in `DATABASE_URL` is wrong.

Next: [Run it and sign in](./run-and-sign-in)
