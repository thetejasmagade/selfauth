---
title: "8. Change a table later"
description: Add a column to your own table in a Fastify SelfAuth project, see which changes selfauth db plan lets through and which it stops, remove a column with approval, and know what to do instead of rolling back.
keywords: [add column, drop column, alter table, migration, db plan, approve-destructive, selfauth_table, rollback, backup]
---

# 8. Change a table later

In this chapter you change a table that already holds data: you add a column, then remove it again, and see which changes `db plan` lets through and which it stops. Say notes should get an optional title. The steps are the ones from chapter 6: describe, generate, review, apply.

## Add a column

Add one line to the `Note` model in `prisma/schema.prisma`:

```prisma
model Note {
  id        String   @id @default(uuid())
  ownerId   String   @map("owner_id")
  title     String?
  text      String
  createdAt DateTime @default(now()) @map("created_at")

  @@index([ownerId])
  @@map("notes")
}
```

The `?` makes it optional. Your existing notes have no title, so a required column would have no value to put in them.

```bash
npx selfauth db generate add_note_title
```

The migration is one line:

```sql
-- AlterTable
ALTER TABLE "notes" ADD COLUMN "title" TEXT;
```

Apply it. On SQLite, stop the server first:

```bash
npx selfauth db migrate
```

```text
Pending migrations (1):
  • 20261119100016_add_note_title  (prisma/migrations/20261119100016_add_note_title/migration.sql)
  ✓ Nothing here loses data or touches SelfAuth's tables.
  ✓ Migrations applied.
```

The table is yours and the change deletes nothing, so `plan` has nothing to warn you about and asks for no approval. Regenerate the client:

```bash
npm run generate
```

### Use the new column

In `src/routes/notes.ts`, accept an optional title when saving. Replace the `db.note.create(...)` call with:

```ts
const title = (req.body as { title?: unknown } | undefined)?.title;
if (title !== undefined && (typeof title !== "string" || title.length > 100)) {
  throw new HttpError(400, "VALIDATION_FAILED", "title must be text, at most 100 characters.");
}
const note = await db.note.create({
  data: { ownerId: auth.context(req)!.userId, title: title ?? null, text },
});
```

`title ?? null` turns "not sent" into an empty title. The project's TypeScript settings tell a missing value apart from an empty one, and Prisma wants `null` for "no title".

Start the server and try it:

```bash
curl "${H[@]}" localhost:3000/api/notes -d '{"title":"Shopping","text":"Eggs and bread"}'
```

```json
{"note":{"id":"7ea3d04e-…","ownerId":"e930577e-…","title":"Shopping","text":"Eggs and bread","createdAt":"2026-11-19T09:07:28.296Z"}}
```

Your older notes come back with `"title":null`.

::: tip MongoDB
MongoDB has no columns to migrate. Add `title: { type: String }` to the schema in `src/db/notes.ts`. Old documents don't have the field.
:::

## What `db plan` stops

`db plan` reads the SQL of each migration that hasn't run yet. It lets your own additions through and stops you for two kinds of change:

| The migration… | Result |
| --- | --- |
| Creates a table, adds a column, adds an index on **your** tables | Goes straight through |
| **Deletes or rewrites data**: drops a table or column, changes a column's type, renames something, deletes rows | Needs your approval |
| Changes one of **SelfAuth's** tables, the ones starting with `auth_` | Needs your approval |

Adding the title fell in the first row. Removing it falls in the second.

### Remove a column

Say titles weren't a good idea after all. Delete the `title` line from the model and generate a migration:

```bash
npx selfauth db generate remove_note_title
```

```text
  ✓ Created prisma/migrations/20261216084046_remove_note_title/migration.sql; review it, then run `selfauth db plan`.
```

Open the file before you do anything else. On SQLite it rebuilds the table without the column:

```sql
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_notes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "owner_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_notes" ("created_at", "id", "owner_id", "text") SELECT "created_at", "id", "owner_id", "text" FROM "notes";
DROP TABLE "notes";
ALTER TABLE "new_notes" RENAME TO "notes";
CREATE INDEX "notes_owner_id_idx" ON "notes"("owner_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
```

The `INSERT … SELECT` copies every note across, minus its title. On PostgreSQL and MySQL the file is a single `ALTER TABLE … DROP COLUMN` statement.

Then see what SelfAuth thinks:

```bash
npx selfauth db plan
```

```text
Pending migrations (1):
  • 20261216084046_remove_note_title  (prisma/migrations/20261216084046_remove_note_title/migration.sql)

Changes that need explicit approval:
  ⚠ [destructive] drop_table notes — 20261216084046_remove_note_title:11
      deletes a table and its rows (SQLite does this to rebuild a table when a column is dropped: check the SQL copies the data first)
  ⚠ [destructive] rename new_notes — 20261216084046_remove_note_title:12
      renames something; code and data that use the old name break
```

Each finding comes with a sentence that says what it means. This time `plan` stops you, because the column's data will be gone.

On SQLite the two findings look worse than the change is. SQLite can't drop a column directly, so Prisma builds a new `notes` table without the column, copies the rows across, drops the old table and renames the new one. Those are the `drop_table` and the `rename`. On PostgreSQL and MySQL you see one finding, `drop_column notes`.

A plain `migrate` refuses:

```bash
npx selfauth db migrate
```

```text
  ✗ plan contains destructive or non-owned changes; review the findings and approve explicitly
```

You've read the SQL and you accept that the titles go. Approve it:

```bash
npx selfauth db migrate --approve-destructive
```

```text
  ✓ Migrations applied.
```

Then run `npm run generate` again and take the `title` handling back out of `src/routes/notes.ts`.

::: warning Use the flag only after reading the findings
`--approve-destructive` means "I've read this". `plan` stays quiet about harmless changes, so each warning it prints deserves that read. Never put the flag in a script by default.
:::

### Change a SelfAuth table

Suppose you want users to have a nickname, and you add `nickname String?` to SelfAuth's `AuthUser` model. The plan says:

```text
Changes that need explicit approval:
  ⚠ [destructive] selfauth_table auth_users — 20261119095926_user_nickname:2
      changes a table SelfAuth owns (auth_…); that can break `selfauth upgrade`
```

SelfAuth's tables come from its own migrations, and `selfauth upgrade` expects to find them as it left them. If you edit one, a later upgrade can fail or overwrite your change, so `plan` stops you.

Leave `auth_users` alone and make a table of your own that points at the user:

```prisma
model Profile {
  userId   String  @id @map("user_id")
  nickname String?

  @@map("profiles")
}
```

It's your table, so the migration goes straight through. Use a table like this for anything else you want to store about a user.

## Undoing a change

SelfAuth has no automatic rollback, because undoing a migration that dropped a column can't bring the data back. Instead:

- **Before you apply,** delete the migration's folder and fix the schema.
- **After you apply,** write a new migration that reverses the change. To bring the title back, add the line to the schema again and run `db generate add_note_title_again`.
- **If data was lost,** restore from a backup. In production, take one before every migration.

`npx selfauth db rollback` prints this same advice.

::: tip Rules for changing tables
- Make new columns optional, or give them a default (`@default(...)`).
- Never edit a migration that has run anywhere. Add a new one.
- Commit the `prisma/migrations/` folder. Your teammates and your production server get the same tables from it.
- Read each `plan`, and find out why it warns before you approve.
:::

Next: [Add a frontend page](./frontend-page)
