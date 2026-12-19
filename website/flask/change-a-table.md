---
title: "8. Change a table later"
description: Add a column to your own table in a Flask (Python) SelfAuth project with a new SQL migration, see which changes selfauth db plan lets through and which it stops, remove a column with approval, and know what to do instead of rolling back.
keywords: [add column, drop column, alter table, sql migration, db plan, approve-destructive, selfauth_table, rollback, backup, flask]
---

# 8. Change a table later

In this chapter you change a table that already holds data: you add a column, then remove it again, and see which changes `db plan` lets through and which it stops. Say notes should get an optional title. You don't edit the migration from chapter 6, because it has already run. You add a new one.

## Add a column

Create `db/migrations/20261218143213_add_note_title/migration.sql`:

```sql
ALTER TABLE notes ADD COLUMN title TEXT;
```

The same line works on SQLite, PostgreSQL and MySQL. The column allows empty values. Your existing notes have no title, so a required column would have no value to put in them.

Apply it:

```bash
npx selfauth db migrate
```

```text
Pending migrations (1):
  • 20261218143213_add_note_title  (db/migrations/20261218143213_add_note_title/migration.sql)
  ✓ Nothing here loses data or touches SelfAuth's tables.
Applied: [20261218143213_add_note_title]
  ✓ Migrations applied.
```

The table is yours and the change deletes nothing, so `plan` has nothing to warn you about and asks for no approval.

::: tip MongoDB
MongoDB has no columns to migrate. Save a `title` field with new documents and read it with `doc.get("title")`, and you're done. Old documents don't have it.
:::

### Use the new column

Three changes in `app/notes.py`. In `to_json`, add the title. The queries will select it as the third column, so `text` and `created_at` move along by one:

```python
    def to_json(row) -> dict:
        return {
            "id": str(row[0]), "ownerId": str(row[1]), "title": row[2], "text": row[3],
            "createdAt": iso(when.read_time(row[4])),
        }
```

In `create_note`, read an optional title and store it. Replace the `note_id = …` line and the `sql.execute(...)` call with:

```python
        title = httpx.body().get("title")
        if title is not None and (not isinstance(title, str) or len(title) > 100):
            raise errors.AuthError(errors.VALIDATION_FAILED, "title must be text, at most 100 characters.")
        note_id = secrets.token_hex(16)
        sql.execute(
            "INSERT INTO notes (id, owner_id, title, text, created_at) VALUES (?, ?, ?, ?, ?)",
            [note_id, auth.context().user_id, title, text, when.t(datetime.now(timezone.utc))],
        )
```

Finally, in each of the four `SELECT id, owner_id, text, created_at` queries, select the title too: `SELECT id, owner_id, title, text, created_at`.

Restart the server and try it:

```bash
curl "${H[@]}" localhost:3000/api/notes -d '{"title":"Shopping","text":"Eggs and bread"}'
```

```json
{"note":{"id":"f26baae5b9955958b879ece7503cecef","ownerId":"1d0db781-795e-417f-8efe-9f3c1de910cf","title":"Shopping","text":"Eggs and bread","createdAt":"2026-12-18T14:32:18.520Z"}}
```

Your older notes come back with `"title":null`.

## What `db plan` stops

`db plan` reads the SQL of every migration that hasn't run yet. It lets your own additions through, and stops you for two kinds of change.

| The migration… | Result |
| --- | --- |
| Creates a table, adds a column, adds an index on **your** tables | Goes straight through |
| **Deletes or rewrites data**: drops a table or column, changes a column's type, renames something, deletes rows | Needs your approval |
| Changes one of **SelfAuth's** tables, the ones starting with `auth_` | Needs your approval |

Adding the title fell in the first row. Removing it falls in the second.

### Remove a column

Say titles weren't a good idea after all. Take the title back out of `notes.py` (the three changes above), then write a migration, `db/migrations/20261218143225_remove_note_title/migration.sql`:

```sql
ALTER TABLE notes DROP COLUMN title;
```

See what SelfAuth thinks:

```bash
npx selfauth db plan
```

```text
Pending migrations (1):
  • 20261218143225_remove_note_title  (db/migrations/20261218143225_remove_note_title/migration.sql)

Changes that need explicit approval:
  ⚠ [destructive] drop_column notes — 20261218143225_remove_note_title:1
      deletes a column and the data in it
```

Each finding comes with a sentence saying what it means. This time `plan` stops you, and for a good reason: every title will be gone. A plain `migrate` refuses:

```bash
npx selfauth db migrate
```

It prints the same findings, then stops:

```text
  ✗ plan contains destructive or non-owned changes; review the findings and approve explicitly
```

You've read the SQL, you know the title data goes, and you're happy with that. Approve it:

```bash
npx selfauth db migrate --approve-destructive
```

```text
Pending migrations (1):
  • 20261218143225_remove_note_title  (db/migrations/20261218143225_remove_note_title/migration.sql)

Changes that need explicit approval:
  ⚠ [destructive] drop_column notes — 20261218143225_remove_note_title:1
      deletes a column and the data in it
Applied: [20261218143225_remove_note_title]
  ✓ Migrations applied.
```

::: warning Don't make a habit of the flag
`--approve-destructive` means "I've read this". Use it only after reading the findings, and never by default. Because `plan` stays quiet about harmless changes, a warning means something, so keep it that way.
:::

### Change a SelfAuth table

Suppose you want users to have a nickname, and you write `ALTER TABLE auth_users ADD COLUMN nickname TEXT;`. The plan says:

```text
Changes that need explicit approval:
  ⚠ [destructive] selfauth_table auth_users — 20261218143229_user_nickname:1
      changes a table SelfAuth owns (auth_…); that can break `selfauth upgrade`
```

SelfAuth's tables come from its own migrations, and `selfauth upgrade` expects to find them as it left them. Edit one and a later upgrade can fail or clash with your change. So the plan stops you and asks you to think.

There's an easier way. Leave `auth_users` alone and make a table of your own that points at the user:

```sql
CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY,
  nickname TEXT
);
```

It's your table, so the migration goes straight through. Do this for anything extra you want to remember about a user. On MySQL, write `user_id CHAR(36)` instead of `TEXT`.

## Undoing a change

There's no automatic rollback, on purpose: "undoing" a migration that dropped a column can't bring the data back. Instead:

- **Before you apply,** delete the migration's folder, or fix it.
- **After you apply,** write a new migration that reverses the change, such as `ALTER TABLE notes ADD COLUMN title TEXT;` again.
- **If data was lost,** restore from a backup. In production, take one before every migration: `pg_dump`, `mysqldump`, or a copy of the SQLite file.

`npx selfauth db rollback` prints this same advice:

```text
  • There is no automatic rollback: restore from a backup, or add a new migration that reverses the change.
```

## Rules of thumb

- New columns should allow empty values, or have a `DEFAULT`.
- Never edit a migration that has already been applied anywhere. Add a new one. SelfAuth stops you if you try.
- Commit the `db/migrations/` folder. It's how your teammates and your production server get the same tables.
- Read every `plan`. When it's quiet you're fine. When it isn't, find out why before you approve.

Next: [Add a frontend page](./frontend-page)
