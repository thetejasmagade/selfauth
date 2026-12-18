---
"@selfauth/cli": patch
"selfauth": patch
---

Flask projects: three fixes.

- `python -m app.cmd.server` reads `.env` again. It checked the environment before loading the file, so on a fresh project it stopped with `SELFAUTH_APP_BASE_URL is required` unless you had exported the variables yourself. The migrate, seed and create-admin commands, `npm run dev` with a frontend, and `app.wsgi` under another WSGI server were not affected. To fix an existing project, add `env_file.load()` as the first line inside the `try:` in `app/cmd/server.py`, with `from .. import env_file` among the imports.
- `pytest` no longer fails once you add a migration that creates a `notes` table. `test_your_own_tables_and_rows_are_untouched` made its own `notes` table and then applied every migration in `db/migrations/`, yours included. It now applies only SelfAuth's migrations.
- `GET /auth/sessions` includes each session's `createdAt` again, as the other backends do. A comment had swallowed the field, so the account page of a React or Vue frontend showed "since Invalid Date" next to each device. To fix an existing project, move `"createdAt": iso(s.created_at),` in `list_sessions` (`app/auth/service.py`) out of the comment that ends the line before it.
