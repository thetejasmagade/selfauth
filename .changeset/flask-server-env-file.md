---
"@selfauth/cli": patch
"selfauth": patch
---

Flask projects: two fixes for a freshly generated project.

- `python -m app.cmd.server` reads `.env` again. It checked the environment before loading the file, so on a fresh project it stopped with `SELFAUTH_APP_BASE_URL is required` unless you had exported the variables yourself. The migrate, seed and create-admin commands, `npm run dev` with a frontend, and `app.wsgi` under another WSGI server were not affected. To fix an existing project, add `env_file.load()` as the first line inside the `try:` in `app/cmd/server.py`, with `from .. import env_file` among the imports.
- `pytest` no longer fails once you add a migration that creates a `notes` table. `test_your_own_tables_and_rows_are_untouched` made its own `notes` table and then applied every migration in `db/migrations/`, yours included. It now applies only SelfAuth's migrations.
