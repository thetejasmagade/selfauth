---
title: "10. Test your endpoints"
description: Run the pytest tests that come with a Flask SelfAuth project, then add tests for the notes endpoints against a temporary SQLite database, covering sign-in, ownership, validation and the admin permission.
keywords: [pytest, flask test client, test_client, integration test, test database, MemoryMailer, flask tests]
---

# 10. Test your endpoints

In this chapter you run the tests that came with the project, then add tests for the notes endpoints. They repeat the checks you made with curl, each time you run them, in under a second.

## The tests you already have

With the virtual environment active, from the project folder:

```bash
pytest
```

```text
============================= test session starts ==============================
platform linux -- Python 3.13.18, pytest-9.2.0, pluggy-1.7.0
rootdir: /home/you/notes-app
configfile: pytest.ini
testpaths: tests
collected 156 items

tests/test_app.py ........                                               [  5%]
tests/test_config.py ..................                                  [ 16%]
tests/test_env_file.py ...                                               [ 18%]
tests/test_hardening.py ............                                     [ 26%]
tests/test_migrations.py .......                                         [ 30%]
tests/test_password.py .                                                 [ 31%]
tests/test_routes.py ..                                                  [ 32%]
tests/test_service.py .....                                              [ 35%]
tests/test_store.py ..sss..sss..sss..sss..sss..sss..sss..sss..sss..sss.. [ 69%]
sss..sss..sss..sss                                                       [ 80%]
tests/test_token_routes.py .....                                         [ 83%]
tests/test_tokens.py .........................                           [100%]

======================= 114 passed, 42 skipped in 1.24s ========================
```

Each dot is a test that passed. The `s` marks are tests that were skipped: they run the store tests against PostgreSQL, MySQL and MongoDB, and only run when you point them at a test server with `TEST_DATABASE_URL`, `TEST_MYSQL_URL` or `TEST_MONGODB_URL`. `tests/support.py` explains each one.

`test_app.py` checks the wiring: registering, signing in and out, the CSRF check. `test_routes.py` checks that `/api/hello` needs a signed-in user. The rest test SelfAuth's core and the database store. None of them need your development database.

## Test the notes

The notes need a real database, so these tests make their own: a fresh SQLite file in a temporary folder, migrated from your `db/migrations/` for every test. Your development data in `app.db` is never touched, and pytest deletes the folder afterwards.

Create `tests/test_notes.py`:

```python
"""The notes endpoints, on a fresh SQLite database migrated from db/migrations."""

from __future__ import annotations

import json

import pytest

from app import routes, store
from app.auth.authz import role_definitions
from app.auth.mailer import MemoryMailer
from app.config import Config, Env, Hashing
from app.factory import build_auth, create_app
from app.store import migrations

PASSWORD = "correct horse battery staple"


class NotesServer:
    """The app as the server builds it, on a temporary database, with emails kept in memory."""

    def __init__(self, tmp_path) -> None:
        config = Config.load("selfauth.config.json")  # your real configuration
        config.local_development()  # plain-http cookies, as in development
        config.authentication.password.hashing = Hashing(memory_kib=64, iterations=1, parallelism=1)  # fast, for tests only
        url = f"file:{tmp_path}/test.db"
        migrations.migrate(url, migrations.load("db/migrations"))
        self.stores = store.connect("sqlite", url)
        self.stores.store.sync_roles(role_definitions(config))
        self.mailer = MemoryMailer()
        env = Env(app_env="test", app_base_url="http://localhost:5173")
        auth = build_auth(config, env, self.stores.store, self.mailer, self.stores.rate_limit_store)
        self.app = create_app(config, auth, mount=lambda a, au: routes.register(a, au, self.stores.db))

    def sign_up(self, email: str):
        """Registers, verifies and signs in `email`. Returns a client that holds the session."""
        client = self.app.test_client()
        post(client, "/auth/register", {"email": email, "password": PASSWORD})
        token = self.mailer.last_to(email).token
        post(client, "/auth/email/verify", {"token": token})
        assert post(client, "/auth/login", {"email": email, "password": PASSWORD}).status_code == 200
        return client


def post(client, path: str, body: dict):
    return client.post(path, data=json.dumps(body), content_type="application/json", headers={"X-SelfAuth-CSRF": "1"})


@pytest.fixture
def server(tmp_path):
    s = NotesServer(tmp_path)
    yield s
    s.stores.close()


def test_notes_refuse_anonymous(server) -> None:
    assert server.app.test_client().get("/api/notes").status_code == 401


def test_notes_list_only_your_own(server) -> None:
    maya, other = server.sign_up("maya@example.test"), server.sign_up("other@example.test")
    assert post(maya, "/api/notes", {"text": "Buy milk"}).status_code == 201
    post(other, "/api/notes", {"text": "Not Maya's"})
    assert [n["text"] for n in maya.get("/api/notes").get_json()["notes"]] == ["Buy milk"]


def test_notes_hide_other_peoples_notes(server) -> None:
    maya, other = server.sign_up("owner@example.test"), server.sign_up("snoop@example.test")
    note_id = post(maya, "/api/notes", {"text": "Private"}).get_json()["note"]["id"]
    assert maya.get(f"/api/notes/{note_id}").status_code == 200
    assert other.get(f"/api/notes/{note_id}").status_code == 404  # not even a hint that it exists


def test_notes_reject_empty_text(server) -> None:
    maya = server.sign_up("empty@example.test")
    assert post(maya, "/api/notes", {"text": "  "}).status_code == 400


def test_admin_list_is_for_admins(server) -> None:
    maya = server.sign_up("notadmin@example.test")
    assert maya.get("/api/admin/notes").status_code == 403
```

What's going on:

- **`NotesServer`** builds the app the way `app/wsgi.py` does, but on the temporary database, with `MemoryMailer` instead of real email. `MemoryMailer` keeps every email in memory, so `last_to(email).token` hands you the verification token without anyone reading a terminal.
- **The password hashing is turned down** for the tests only. Real hashing is slow by design, and the tests sign up several users.
- **`sign_up`** does what you did with curl in chapter 2: register, verify, sign in. Flask's test client keeps the session cookie, like the `jar` file did.
- **The requests never touch the network.** The test client hands each one straight to the app, so the tests are fast and need no free port.
- **`test_notes_list_only_your_own` and `test_notes_hide_other_peoples_notes` are the important ones.** They prove that one user can't see another's notes, in the list or by id.

The test reads your real `selfauth.config.json`, so it checks the permissions you ship.

## Run them

```bash
pytest tests/test_notes.py -v
```

```text
tests/test_notes.py::test_notes_refuse_anonymous PASSED                  [ 20%]
tests/test_notes.py::test_notes_list_only_your_own PASSED                [ 40%]
tests/test_notes.py::test_notes_hide_other_peoples_notes PASSED          [ 60%]
tests/test_notes.py::test_notes_reject_empty_text PASSED                 [ 80%]
tests/test_notes.py::test_admin_list_is_for_admins PASSED                [100%]

============================== 5 passed in 0.18s ===============================
```

::: details PostgreSQL, MySQL or MongoDB
These tests need SQLite migrations. A project created for PostgreSQL or MySQL has migrations written for that database, and SelfAuth's first one doesn't run on SQLite. MongoDB has none at all. There, give each test a new, empty database on a test server instead. `fresh()` in `tests/support.py` shows how the generated store tests do it, from `TEST_DATABASE_URL`, `TEST_MYSQL_URL` or `TEST_MONGODB_URL`. Pass that database's address to `store.connect` with your database's name (`"postgresql"`, `"mysql"` or `"mongodb"`). Never point the tests at your development or production database: they write to it, and a second run finds the first run's notes.
:::

## Check it worked

Break something on purpose. In `notes.py`, change the query in `my_notes` so it no longer filters by owner:

```python
        rows = sql.query("SELECT id, owner_id, text, created_at FROM notes ORDER BY created_at DESC")
```

Run the tests again. The ownership test fails:

```text
>       assert [n["text"] for n in maya.get("/api/notes").get_json()["notes"]] == ["Buy milk"]
E       assert ["Not Maya's", 'Buy milk'] == ['Buy milk']
E         
E         At index 0 diff: "Not Maya's" != 'Buy milk'
E         Left contains one more item: 'Buy milk'
E         Use -v to get more diff

tests/test_notes.py:64: AssertionError
=========================== short test summary info ============================
FAILED tests/test_notes.py::test_notes_list_only_your_own - assert ["Not Maya...
1 failed, 4 passed in 0.17s
```

Put it back. That's what the test is for.

## What you don't need to test

The security rules inside `app/auth/` (password hashing, session expiry, rate limits, CSRF) are covered by SelfAuth's own suite of 90 security checks, run against every backend and database. Spend your tests on your own rules: who may do what, and what each endpoint accepts.

## If something went wrong

- **`ConfigError: read selfauth.config.json: No such file or directory`.** Run `pytest` from the project folder, the one with `pytest.ini`.
- **`ModuleNotFoundError: No module named 'pytest'`** (or `pytest: command not found`). Install `requirements-dev.txt`, not only `requirements.txt` (chapter 1), with the virtual environment active.
- **`AttributeError: 'NoneType' object has no attribute 'token'`.** No email went to that address, so `last_to` found nothing. Check that the address in `sign_up` matches the one you register.
- **`unknown permission`.** The notes permissions from chapter 5 aren't in `selfauth.config.json`.

Next: [Get ready for production](./production)
