---
title: "6. Add a table"
description: Add your own notes table to a Flask (Python) SelfAuth project with a plain SQL migration for SQLite, PostgreSQL or MySQL, review it with selfauth db plan and apply it. With the MongoDB equivalent.
keywords: [python migration, sql migration, db/migrations, selfauth db plan, db migrate, add table, mongodb index, flask]
---

# 6. Add a table

In this chapter you create a `notes` table for the notes app, with the same migration commands you used for SelfAuth's own tables in chapter 1.

A Flask project keeps its migrations as plain SQL files, which you write yourself. The workflow is:

1. **Write** the SQL in a new folder under `db/migrations/`.
2. **Review** it with `npx selfauth db plan`.
3. **Apply** it with `npx selfauth db migrate`.

The Node backends have `npx selfauth db generate` to write the SQL from a schema. A Flask project has no schema file to compare against, so there the command only tells you what to do:

```text
  • Add a new directory under db/migrations/ with a migration.sql file, then run `selfauth db migrate`.
```

## Write the migration

Each migration is a folder holding one file, `migration.sql`. Migrations run in the order of their folder names, so start the name with the date and time, then say what it does:

```text
db/migrations/20261218143132_add_notes/migration.sql
```

Use the current date and time, `YYYYMMDDHHMMSS`. In bash, `date -u +%Y%m%d%H%M%S` prints it. Then write the SQL for your database:

::: code-group

```sql [SQLite]
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX notes_owner_id_idx ON notes (owner_id);
```

```sql [PostgreSQL]
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL
);

CREATE INDEX notes_owner_id_idx ON notes (owner_id);
```

```sql [MySQL]
CREATE TABLE notes (
  id VARCHAR(36) NOT NULL PRIMARY KEY,
  owner_id CHAR(36) NOT NULL,
  text TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL
);

CREATE INDEX notes_owner_id_idx ON notes (owner_id);
```

:::

Line by line:

- `notes` is the table's name. Lowercase plural is the usual style, and it keeps clear of SelfAuth's tables, which all start with `auth_`.
- `owner_id` holds the id of the user who wrote the note.
- `created_at` records when, so you can show the newest first. SQLite has no date type, so SelfAuth stores times there as milliseconds since 1970, in an `INTEGER`. PostgreSQL and MySQL have real date types. The Python code in the next chapter converts for you, whichever you use.
- The index makes "find this user's notes" fast, even with millions of rows.

::: details MongoDB
MongoDB doesn't need a migration for a new collection. It appears the first time you save a document. You only need the index on `ownerId`: open `app/cmd/migrate.py`, and right after the line `ran = store.migrate(database, url, args.dir)`, add:

```python
        # Your own indexes (MongoDB only): created here, with SelfAuth's, never when the server starts.
        if database == "mongodb":
            from ..store import mongostore

            db = mongostore.open_database(url)
            db["notes"].create_index("ownerId")
            db.client.close()
```

Then run `npx selfauth db migrate` as below. On MongoDB it prints `No pending migrations.`, because it lists only SelfAuth's own indexes, but it creates yours all the same.
:::

## Review and apply

```bash
npx selfauth db plan
```

```text
Pending migrations (1):
  • 20261218143132_add_notes  (db/migrations/20261218143132_add_notes/migration.sql)
  ✓ Nothing here loses data or touches SelfAuth's tables.
```

`plan` reads every migration that hasn't run yet and looks for statements that could lose data (dropping a table or a column, changing a type) and for changes to SelfAuth's own tables. A new table of yours does neither, so it's clear. Apply it:

```bash
npx selfauth db migrate
```

```text
Pending migrations (1):
  • 20261218143132_add_notes  (db/migrations/20261218143132_add_notes/migration.sql)
  ✓ Nothing here loses data or touches SelfAuth's tables.
Applied: [20261218143132_add_notes]
  ✓ Migrations applied.
```

## Check it worked

```bash
npx selfauth db status
```

```text
applied: [20261116085533_selfauth_init 20261210065756_selfauth_tokens 20261218143132_add_notes]
pending: []
```

## If something went wrong

- **A syntax error from the database.** The SQL is for another database: check you used the tab for yours. On SQLite and PostgreSQL nothing was applied, so fix the file and run `migrate` again. MySQL keeps the statements that ran before the error, so drop what they created first.
- **The migration doesn't show up as pending.** The file must be called exactly `migration.sql`, inside its own folder directly under `db/migrations/`.
- **`migration 20261218143132_add_notes: migration.sql is missing`.** The folder exists but has no `migration.sql` in it, or the file has another name. Every `db` command stops until you add the file or delete the folder.
- **`ModuleNotFoundError: No module named 'argon2'` from `npx selfauth db`.** The command runs Python from the project's `.venv` folder, or the `python3` on your `PATH` if there's none. Create the virtual environment as `.venv` (chapter 1), or activate yours first.
- **You made a mistake in a migration you haven't applied yet.** Fix the file and run `plan` again. Once a migration has been applied, don't edit it. Add a new one instead (that's the next chapter but one). If you edit one by accident, SelfAuth notices and stops: `migration 20261218143132_add_notes was applied and has been edited since; add a new migration instead of changing an applied one`.

Next: [Build the notes endpoints](./notes)
