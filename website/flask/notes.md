---
title: "7. Build the notes endpoints"
description: Write the notes endpoints for a Flask (Python) SelfAuth project, save a note, list your own notes, read one note only if it's yours and an admin-only list of everyone's, then try them as a user and as an admin.
keywords: [require_permission, authorize_resource, ownership_policy, protected routes, flask endpoint, ownership, admin endpoint, view_any, 404]
---

# 7. Build the notes endpoints

In this chapter you use the permissions from [chapter 5](./permissions) and the table from [chapter 6](./add-a-table) to write the notes endpoints, then try them as Maya and as Sam. The four endpoints use two kinds of guard:

| Endpoint | Guard | Does |
| --- | --- | --- |
| `POST /api/notes` | `require_permission("notes.create")` | Saves a note for the signed-in user |
| `GET /api/notes` | `require_permission("notes.view")` | Lists *your own* notes |
| `GET /api/notes/<id>` | `authorize_resource("notes.view", …)` | Reads one note, if it's yours (or you're an admin) |
| `GET /api/admin/notes` | `require_permission("notes.view_any")` | Lists *everyone's* notes, for admins |

`require_permission` checks one thing: does this user have the permission? That covers saving a note or listing your own. `GET /api/notes/<id>` needs more, because Maya has `notes.view` but must not read Sam's note by guessing its id. `authorize_resource` also checks that this particular note is hers.

## Write them

Create a new file next to `routes.py`, so `routes.py` stays short:

::: code-group

```python [SQLite, PostgreSQL, MySQL: app/notes.py]
"""The notes endpoints: save a note, list your own, read one if it's yours, and an admin list."""

from __future__ import annotations

import secrets
from datetime import datetime, timezone

from flask import Flask, jsonify

from . import httpx
from .auth import errors
from .auth.authz import Resource, ownership_policy
from .auth.clock import iso
from .flask_auth import Auth
from .store import DB


def register_notes(app: Flask, auth: Auth, db: DB) -> None:
    sql = db.sql  # the same connection SelfAuth uses
    when = sql.dialect  # turns a datetime into what this database stores, and back

    def to_json(row) -> dict:
        return {
            "id": str(row[0]), "ownerId": str(row[1]), "text": row[2],
            "createdAt": iso(when.read_time(row[3])),
        }

    def load(note_id: str) -> Resource | None:
        # How SelfAuth finds a note and its owner, for authorize_resource below.
        row = sql.query_one("SELECT owner_id FROM notes WHERE id = ?", [note_id])
        return None if row is None else Resource("note", note_id, str(row[0]))

    auth.policies.register("note", ownership_policy(load))
    api = auth.protected(app, "/api")

    # Save a note for the signed-in user.
    @api.post("/notes", auth.require_permission("notes.create"))
    def create_note():
        text = httpx.body().get("text")
        if not isinstance(text, str) or not text.strip() or len(text) > 2000:
            raise errors.AuthError(errors.VALIDATION_FAILED, "text is required, at most 2000 characters.")
        note_id = secrets.token_hex(16)
        sql.execute(
            "INSERT INTO notes (id, owner_id, text, created_at) VALUES (?, ?, ?, ?)",
            [note_id, auth.context().user_id, text, when.t(datetime.now(timezone.utc))],
        )
        row = sql.query_one("SELECT id, owner_id, text, created_at FROM notes WHERE id = ?", [note_id])
        return jsonify({"note": to_json(row)}), 201

    # The signed-in user's own notes, newest first.
    @api.get("/notes", auth.require_permission("notes.view"))
    def my_notes():
        rows = sql.query(
            "SELECT id, owner_id, text, created_at FROM notes WHERE owner_id = ? ORDER BY created_at DESC",
            [auth.context().user_id],
        )
        return jsonify({"notes": [to_json(r) for r in rows]})

    # One note: its owner, or anyone with notes.view_any.
    @api.get("/notes/<note_id>", auth.authorize_resource("notes.view", "note", "note_id"))
    def one_note(note_id: str):
        row = sql.query_one("SELECT id, owner_id, text, created_at FROM notes WHERE id = ?", [note_id])
        return jsonify({"note": to_json(row)})

    # Admins only: everyone's notes.
    @api.get("/admin/notes", auth.require_permission("notes.view_any"))
    def all_notes():
        rows = sql.query("SELECT id, owner_id, text, created_at FROM notes ORDER BY created_at DESC")
        return jsonify({"notes": [to_json(r) for r in rows]})
```

```python [MongoDB: app/notes.py]
"""The notes endpoints: save a note, list your own, read one if it's yours, and an admin list."""

from __future__ import annotations

import secrets
from datetime import datetime, timezone

from flask import Flask, jsonify

from . import httpx
from .auth import errors
from .auth.authz import Resource, ownership_policy
from .auth.clock import iso
from .flask_auth import Auth
from .store import DB


def register_notes(app: Flask, auth: Auth, db: DB) -> None:
    notes = db.mongo["notes"]  # the same database SelfAuth uses

    def to_json(doc) -> dict:
        return {"id": doc["_id"], "ownerId": doc["ownerId"], "text": doc["text"], "createdAt": iso(doc["createdAt"])}

    def load(note_id: str) -> Resource | None:
        # How SelfAuth finds a note and its owner, for authorize_resource below.
        doc = notes.find_one({"_id": note_id}, {"ownerId": 1})
        return None if doc is None else Resource("note", note_id, doc["ownerId"])

    auth.policies.register("note", ownership_policy(load))
    api = auth.protected(app, "/api")

    # Save a note for the signed-in user.
    @api.post("/notes", auth.require_permission("notes.create"))
    def create_note():
        text = httpx.body().get("text")
        if not isinstance(text, str) or not text.strip() or len(text) > 2000:
            raise errors.AuthError(errors.VALIDATION_FAILED, "text is required, at most 2000 characters.")
        doc = {
            "_id": secrets.token_hex(16), "ownerId": auth.context().user_id, "text": text,
            "createdAt": datetime.now(timezone.utc),
        }
        notes.insert_one(doc)
        return jsonify({"note": to_json(doc)}), 201

    # The signed-in user's own notes, newest first.
    @api.get("/notes", auth.require_permission("notes.view"))
    def my_notes():
        docs = notes.find({"ownerId": auth.context().user_id}).sort("createdAt", -1)
        return jsonify({"notes": [to_json(d) for d in docs]})

    # One note: its owner, or anyone with notes.view_any.
    @api.get("/notes/<note_id>", auth.authorize_resource("notes.view", "note", "note_id"))
    def one_note(note_id: str):
        return jsonify({"note": to_json(notes.find_one({"_id": note_id}))})

    # Admins only: everyone's notes.
    @api.get("/admin/notes", auth.require_permission("notes.view_any"))
    def all_notes():
        return jsonify({"notes": [to_json(d) for d in notes.find().sort("createdAt", -1)]})
```

:::

The SQL version runs unchanged on SQLite, PostgreSQL and MySQL: `?` is the placeholder on all three, and `sql.dialect` stores and reads times the way each database expects.

Then connect them in `routes.py`. Add the import at the top:

```python
from .notes import register_notes
```

and at the end of `register`:

```python
    # The notes need a database. Without one (the in-memory store) they are left out.
    if db.sql is not None:
        register_notes(app, auth, db)
```

On MongoDB, check `db.mongo is not None` instead. Restart the server.

## What makes this safe

- **`auth.protected(app, "/api")`** gives you a group of routes that are refused unless a guard allows them. Forget the guard on a new notes route and it answers `403` instead of being open to everyone.
- **`auth.require_permission("notes.create")`** checks the permission before your function runs. Someone signed in without it gets `403`. Someone not signed in at all gets `401`.
- **The owner comes from the session.** `auth.context().user_id` is the signed-in user, worked out on the server. Never take an owner id from the request body, or anyone could save notes as someone else.
- **The list is filtered in the query.** `WHERE owner_id = ?` asks the database for this user's notes only. Don't load everything and filter afterwards. It's slower, and one mistake shows other people's data.
- **The values go in as a list after the SQL,** never pasted into the SQL string with an f-string. That's what keeps a note containing `'; DROP TABLE notes; --` a harmless note.
- **`authorize_resource` checks the one record.** It looks the note up with the `load` function you registered under `"note"`, then allows the request if the user has `notes.view` *and* owns it, or has `notes.view_any`. That `_any` rule is why the admin list and the single-note endpoint share one permission.
- **Database errors** need nothing from you. The caller gets a plain `500` in the standard error format, and the details stay in the server log.
- **The admin endpoint is a separate route** with its own permission. That's easier to read and to test than one endpoint that behaves differently depending on who calls it.

## Try it as Maya

Make sure Maya is signed in (`H` from chapter 5), then save two notes:

```bash
curl "${H[@]}" localhost:3000/api/notes -d '{"text":"Buy milk"}'
curl "${H[@]}" localhost:3000/api/notes -d '{"text":"Call the dentist"}'
```

```json
{"note":{"id":"2d204e6b607abfa87cd5c3a51dcffdd1","ownerId":"1d0db781-795e-417f-8efe-9f3c1de910cf","text":"Buy milk","createdAt":"2026-12-18T14:31:58.676Z"}}
{"note":{"id":"868e8f9e284bfc01856902df39c38f92","ownerId":"1d0db781-795e-417f-8efe-9f3c1de910cf","text":"Call the dentist","createdAt":"2026-12-18T14:31:58.687Z"}}
```

The ids come from `secrets.token_hex(16)`, Python's generator for random values that nobody can guess.

List them:

```bash
curl "${H[@]}" localhost:3000/api/notes
```

```json
{"notes":[{"id":"868e8f9e284bfc01856902df39c38f92","ownerId":"1d0db781-…","text":"Call the dentist",…},{"id":"2d204e6b607abfa87cd5c3a51dcffdd1","ownerId":"1d0db781-…","text":"Buy milk",…}]}
```

Now try the admin list:

```bash
curl "${H[@]}" localhost:3000/api/admin/notes
```

```json
{"error":{"code":"FORBIDDEN","message":"You do not have permission to perform this action.","requestId":"a0ac11da-9f13-4e0d-9b08-aed0aeb65bd4"}}
```

Maya isn't an admin, so she's refused.

## Read one note

Copy the `id` of one of Maya's notes and read it:

```bash
curl "${H[@]}" localhost:3000/api/notes/2d204e6b607abfa87cd5c3a51dcffdd1
```

```json
{"note":{"id":"2d204e6b607abfa87cd5c3a51dcffdd1","ownerId":"1d0db781-795e-417f-8efe-9f3c1de910cf","text":"Buy milk","createdAt":"2026-12-18T14:31:58.676Z"}}
```

Now ask for an id that doesn't exist:

```bash
curl "${H[@]}" localhost:3000/api/notes/does-not-exist
```

```json
{"error":{"code":"NOT_FOUND","message":"Not found.","requestId":"f9b4e484-39d0-4fc7-856c-a0740f0ec634"}}
```

You'll try someone else's note in a moment. It gives exactly the same answer.

## Try it as Sam

Sam (`A`) saves a note of his own, then lists notes:

```bash
curl "${A[@]}" localhost:3000/api/notes -d '{"text":"Sam was here"}'
curl "${A[@]}" localhost:3000/api/notes
```

```json
{"notes":[{"id":"ab70aca1b492e629eb31b06dc86c9f0c","ownerId":"1d1f060e-…","text":"Sam was here",…}]}
```

Only his own note, even though he's an admin. Now swap: Maya asks for Sam's note, using the `id` from his list:

```bash
curl "${H[@]}" localhost:3000/api/notes/ab70aca1b492e629eb31b06dc86c9f0c
```

```json
{"error":{"code":"NOT_FOUND","message":"Not found.","requestId":"c69ca017-94b9-4e0b-970a-7637a3dd0707"}}
```

`NOT_FOUND`, not `FORBIDDEN`. Maya can't tell that the note exists. A "forbidden" answer would confirm that the id is real. Sam, holding `notes.view_any`, can read Maya's note at `/api/notes/<her id>`.

Back to the lists. The admin list is where Sam sees everything:

```bash
curl "${A[@]}" localhost:3000/api/admin/notes
```

```json
{"notes":[{"text":"Sam was here",…},{"text":"Call the dentist",…},{"text":"Buy milk",…}]}
```

## Check it worked

You should have seen all of this:

- Maya can save notes and sees only her own.
- Maya can read one of her notes by id, and gets `NOT_FOUND` for Sam's.
- Maya gets `403` from the admin list.
- Sam sees only his own notes at `/api/notes`, and all three at `/api/admin/notes`.

Also try an empty note, `-d '{"text":"   "}'`. You should get `VALIDATION_FAILED`.

## If something went wrong

- **`NOT_FOUND` for every notes URL.** `register_notes` isn't being called. Check the lines at the end of `register`, that `DATABASE_URL` is set (without a database the notes are left out), and that you restarted the server.
- **`NOT_FOUND` for every note by id, your own included.** The `"note"` in `auth.policies.register("note", …)` must match the `"note"` in `authorize_resource(…)`, exactly. So must the `"note_id"` there and the `<note_id>` in the path.
- **The server stops at startup with `policy for 'note' already registered`.** `register_notes` is called twice. Call it once, in `register`.
- **`FORBIDDEN` for Maya on `/api/notes`.** The permissions aren't in the database. Run `python -m app.cmd.seed` (chapter 5).
- **`INTERNAL_ERROR`, and the server log says `no such table: notes`.** The migration didn't run. Run `npx selfauth db migrate`.

Next: [Change a table later](./change-a-table)
