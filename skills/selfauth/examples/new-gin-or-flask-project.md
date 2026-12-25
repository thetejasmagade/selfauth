# Example: a new Flask (or Gin) project

> **Developer:** I want a small notes API in Python with login and per-user notes. SQLite is fine.

**1. Inspect.** `node <skill>/scripts/detect-project.ts notes` reports `recommendation: init`.

**2–5.** Supported: Flask + SQLite, for new projects
([framework-support](../references/framework-support.md)). Check that Python 3.11+ is installed
(`python3 --version`). The domain suggests `notes.view` and `notes.create`.

**6. Plan.** Show the `--dry-run`, then run it after approval:

```bash
selfauth init notes --backend flask --database sqlite --permissions notes.view,notes.create --yes
```

The CLI prints the next steps. Run them:

```bash
cd notes
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt   # requirements-dev.txt brings pytest
cp .env.example .env   # the developer sets DATABASE_URL=file:./app.db
selfauth db plan       # shown to the developer
selfauth db migrate
python -m app.cmd.seed
```

```text
  ✓ Nothing here loses data or touches SelfAuth's tables.
Applied: [20261116085533_selfauth_init 20261210065756_selfauth_tokens]
  ✓ Migrations applied.
Synchronized roles: ['admin', 'user']
```

**7. Integrate.** Add the notes routes in `app/routes.py`, following the Flask section of
[backends](../references/backends.md#flask):
- `api = auth.protected(app, "/api")`;
- `auth.require_permission("notes.create")` on the create route;
- an `ownership_policy` registered for `note`, with `auth.authorize_resource("notes.view", "note", "note_id")` on the single-note route.

Permissions go in `selfauth.config.json`; run the seed again after changing them. The core in
`app/auth/` stays as generated.

**8. Validate.** Start the server (`python -m app.cmd.server`), then probe it. Pass `--protected`
once for each route you added, as well as the generated `/api/hello`:

```bash
node <skill>/scripts/validate-auth.ts notes --url http://localhost:3000 --protected /api/hello
```

```text
PASS    selfauth validate — selfauth configuration is valid; 59 generated file(s) unchanged
PASS    selfauth doctor — 1 warning(s)
WARN    doctor warning — no email provider yet: implement create_mailer in app/mailer.py before production
PASS    backend: pytest
PASS    GET /auth/me without a session — 401 UNAUTHENTICATED; expected 401 UNAUTHENTICATED
PASS    POST /auth/logout without the CSRF header — 403 CSRF_FAILED; expected 403 CSRF_FAILED
PASS    GET /api/hello without a session — 401 UNAUTHENTICATED; expected 401 UNAUTHENTICATED

RESULT: PASS
```

**9. Report.** List `app/routes.py` and `selfauth.config.json` as your changes. Under manual steps,
list the email provider (`create_mailer` in `app/mailer.py`) and the first administrator
(`python -m app.cmd.create_admin <email>`, after that account is registered and verified).

**The same project in Gin:** `--backend gin` (Go 1.26+). The steps are `go run ./cmd/migrate up`
(or `selfauth db migrate`), `go run ./cmd/seed` and `go run ./cmd/server`. Routes go in
`internal/routes/routes.go`, with `a.RequirePermission(...)` and `a.AuthorizeResource(...)`, and
validation runs `go vet` and `go test` in place of pytest.
