---
title: "1. Create your project"
description: Generate a Flask (Python) project with SelfAuth, create a virtual environment, copy its settings, create the database and seed the roles.
keywords: [selfauth init, flask, python, venv, pip, create project, sqlite, db migrate, seed]
---

# 1. Create your project

In this chapter you generate the project, install what it needs into a virtual environment and create its database. At the end, `selfauth validate` confirms that everything is in place.

## Generate it

Open a terminal in the folder where you keep your projects and run:

```bash
npx selfauth@latest init notes-app --backend flask --database sqlite --frontend none
```

`notes-app` names the new folder. SelfAuth lists the files as it writes them and finishes with:

```text
  ✓ Created 60 files and selfauth.manifest.json
```

Leave out the options and `npx selfauth@latest init notes-app` asks the same questions one at a time.

::: details Using PostgreSQL, MySQL or MongoDB instead?
Change `--database`:

```bash
npx selfauth@latest init notes-app --backend flask --database postgresql --frontend none
```

The values are `postgresql`, `mysql`, `sqlite`, `mongodb` and `memory`. Create an empty database first. In a moment you put its address in `.env`. The project's `requirements.txt` lists only the Python driver for the database you chose.
:::

::: details Want React or Vue pages too?
Use `--frontend react` or `--frontend vue`. The project then has two folders: `server/` holds the Python code and `client/` holds the pages. Every Python file this guide mentions sits inside `server/`, so `app/routes.py` becomes `server/app/routes.py`, and the virtual environment lives in `server/.venv`. The project's README lists the first-run steps, and [chapter 9](./frontend-page) explains the rest. To try the pages in a browser, see [Open the frontend and try it](./try-the-frontend).
:::

## A virtual environment

Python projects keep their libraries in a *virtual environment*, a folder that belongs to this project alone. Create one and install what the project needs:

::: code-group

```bash [macOS / Linux]
cd notes-app
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
```

```powershell [Windows PowerShell]
cd notes-app
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
```

:::

`requirements.txt` lists what the server needs: Flask, an Argon2 library for passwords, `cryptography` for access tokens, the Waitress web server and your database's driver. `requirements-dev.txt` adds `pytest` for the tests.

Your prompt now starts with `(.venv)`. Every `python` command in this guide expects the environment to be active. Open a new terminal and you need to run the `source` (or `Activate.ps1`) line again.

## Your settings

Create your settings file by copying the example:

::: code-group

```bash [macOS / Linux]
cp .env.example .env
```

```powershell [Windows PowerShell]
Copy-Item .env.example .env
```

:::

`.env` holds the settings that differ between your computer and production: the port, your frontend's address and the database address. For SQLite it already points at a file called `app.db`, so you can leave it as it is. The server, the Python commands and `npx selfauth db` all read `.env` by themselves. A variable you've already set in your terminal wins over the file.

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
python -m app.cmd.seed
```

```text
Synchronized roles: ['admin', 'user']
```

The server never migrates or seeds by itself, so you decide when your database changes. `python -m app.cmd.migrate up` applies migrations too, without the review. The steps that `init` printed use it, and so does the deploy in chapter 11.

::: tip MongoDB
MongoDB has no SQL migrations. `npx selfauth db migrate` creates the indexes SelfAuth needs instead, such as the one that keeps emails unique. The commands stay the same.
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
  ✓ 59 generated file(s) unchanged

All checks passed.
```

You now have a Python API with sign-up and sign-in. In the next chapter you start it and try it.

## If something went wrong

- **`npm warn exec The following package was not found and will be installed: selfauth@…`** The first `npx selfauth` inside the project downloads the CLI once. That's expected.
- **`ModuleNotFoundError: No module named 'argon2'`** (or `flask`). The virtual environment isn't active in this terminal. Run `source .venv/bin/activate` (`.venv\Scripts\Activate.ps1` on Windows) and try again.
- **`DATABASE_URL is not set, so there is no database to connect to.`** You skipped copying `.env.example` to `.env`, or ran the command outside the `notes-app` folder.
- **`python3: command not found`.** Python isn't installed, or isn't on your `PATH`. On Windows the command is `python`.
- **`connection refused`** (PostgreSQL, MySQL, MongoDB). The database isn't running, or the address, user or password in `DATABASE_URL` is wrong.

Next: [Run it and sign in](./run-and-sign-in)
