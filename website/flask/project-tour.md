---
title: "3. Find your way around"
description: The files in a generated Flask (Python) project, which ones you'll change, which ones to leave alone, and the commands you'll use.
keywords: [flask project structure, python project layout, app/routes.py, selfauth.config.json, app/auth, flask_auth, mailer, db/migrations]
---

# 3. Find your way around

In this chapter you get to know the generated files: which ones you change, which ones you leave alone, and the commands you'll run. You change only the files marked ★.

```text
notes-app/
├── app/
│   ├── cmd/
│   │   ├── server.py           starts the server
│   │   ├── migrate.py          applies db/migrations
│   │   ├── seed.py             writes roles and permissions to the database
│   │   └── create_admin.py     makes an account an administrator
│   ├── routes.py               ★ your endpoints
│   ├── mailer.py               ★ connects your email provider (chapter 11)
│   ├── wsgi.py                 builds the app from the environment
│   ├── factory.py              puts the Flask app together
│   ├── config.py               reads selfauth.config.json and the environment
│   ├── env_file.py             loads .env in development
│   ├── httpx.py                error responses, request ids, body limit
│   ├── auth/                   SelfAuth's core: read it, don't change it
│   ├── flask_auth.py           SelfAuth for Flask: cookies, CSRF, the /auth routes, guards
│   └── store/                  opens the database
├── db/
│   └── migrations/             ★ one folder per database change, plain SQL
├── tests/                      ★ pytest tests; add yours here (chapter 10)
├── selfauth.config.json        ★ roles, permissions, password rules, session length
├── requirements.txt            what the server installs
├── requirements-dev.txt        adds pytest
├── .env                        your local settings, never committed
└── selfauth.manifest.json      a record of what SelfAuth generated
```

## The files that matter

**`app/routes.py`** is where your endpoints go. Its `register` function is called once, after SelfAuth has been installed, so every endpoint you add there already knows who's signed in. It receives three things:

| | What it is |
| --- | --- |
| `app` | The Flask app |
| `auth` | SelfAuth: the guards that protect routes, and `auth.context()` to find out who's calling |
| `db` | The database, for your own tables: `db.sql` on PostgreSQL, MySQL and SQLite, or `db.mongo` (a PyMongo database) on MongoDB. Both are `None` if the app runs without a database. |

**`selfauth.config.json`** holds every setting: which permissions exist, which role gets which, how long sessions last, how long passwords must be. Changing behavior almost always means changing this file, not code. The [configuration reference](/reference/config-file) lists everything.

**`db/migrations/`** holds your database changes as plain SQL files, one folder each. SelfAuth's own tables are in the first two. You'll add yours in [chapter 6](./add-a-table).

**`app/auth/`** is the security core: password hashing, sessions, rate limits. It's tested by SelfAuth's suite of security checks. Read it as much as you like. If you change it, SelfAuth's checks no longer cover your version. `npx selfauth validate` tells you if a file there has changed.

## How a request flows

`build()` in `app/wsgi.py` is short, so read it. It does this, in order:

1. loads `.env`, then reads and checks the environment variables,
2. loads `selfauth.config.json`,
3. creates the mailer,
4. opens the database,
5. creates SelfAuth,
6. builds the Flask app and calls your `register`.

`python -m app.cmd.server` calls `build()` and then starts listening.

In the app, a request gets a request id and its JSON body is checked against the size limit. Then SelfAuth's hooks run: CORS, the session cookie, the CSRF check. Then the routes: `/health`, `/auth/...`, then yours. If nothing matches, the caller gets a `404`. Errors come back in the same JSON shape everywhere: `{"error": {"code": "...", "message": "...", "requestId": "..."}}`.

## The commands

| Command | What it does |
| --- | --- |
| `python -m app.cmd.server` | Starts the server. Stop it with Ctrl+C and start it again after a change. |
| `pytest` | Runs every test |
| `python -m app.cmd.seed` | Writes roles and permissions to the database |
| `python -m app.cmd.create_admin you@example.com` | Makes an account an administrator |
| `python -m app.cmd.migrate status` | Lists applied and pending migrations |
| `python -m app.cmd.migrate up` | Applies pending migrations, without the review |

And the `selfauth` commands you'll use most:

| Command | What it does |
| --- | --- |
| `npx selfauth db plan` | Shows which migrations would run, and warns about risky ones |
| `npx selfauth db migrate` | Applies them |
| `npx selfauth validate` | Checks your configuration and which generated files you changed |
| `npx selfauth doctor` | Checks whether you're ready for production |

The `python` commands need the virtual environment active. All of them, and the `selfauth db` commands, read `.env` by themselves.

## Check it worked

Open `app/routes.py`. You should see `def register(app: Flask, auth: Auth, db: DB) -> None:` and the `/api/hello` endpoint you called in the last chapter. That's where you'll work next.

Next: [Add endpoints](./endpoints)
