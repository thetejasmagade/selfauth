---
"@selfauth/cli": patch
"selfauth": patch
---

Flask projects: `python -m app.cmd.server` reads `.env` again. It checked the environment before loading the file, so on a fresh project it stopped with `SELFAUTH_APP_BASE_URL is required` unless you had exported the variables yourself. The migrate, seed and create-admin commands, and `app.wsgi` under another WSGI server, were not affected. To fix an existing project, add `env_file.load()` as the first line inside the `try:` in `app/cmd/server.py`, with `from .. import env_file` among the imports.
