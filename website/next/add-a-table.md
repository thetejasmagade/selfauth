---
title: "6. Add a table"
description: Add your own notes table to a Next.js SelfAuth project with a Prisma model and a migration, review it with selfauth db plan and apply it. With the MongoDB equivalent.
keywords: [prisma model, migration, selfauth db generate, db plan, db migrate, add table, mongodb index, mongoose model, next.js]
---

# 6. Add a table

In this chapter you create a `notes` table for the app's data, with the same migration tools that created SelfAuth's tables in chapter 1.


Each change to the database takes the same four steps:

1. **Describe** the change in your schema.
2. **Generate** a migration, a file of SQL that makes the change.
3. **Review** it with `npx selfauth db plan`.
4. **Apply** it with `npx selfauth db migrate`.

::: warning SQLite: stop the server first
SQLite can't change the file while another program has it open. Stop `npm run dev` (Ctrl+C in its terminal) before you run `db migrate`, and start it again afterwards. PostgreSQL, MySQL and MongoDB don't need this.
:::

## Describe the table

::: code-group

```prisma [PostgreSQL, MySQL, SQLite: prisma/schema.prisma]
// Add this at the end of the file.
model Note {
  id        String   @id @default(uuid())
  ownerId   String   @map("owner_id")
  text      String
  createdAt DateTime @default(now()) @map("created_at")

  @@index([ownerId])
  @@map("notes")
}
```

```ts [MongoDB: src/db/notes.ts (new file)]
import { Schema, type Connection } from "mongoose";

const noteSchema = new Schema(
  {
    ownerId: { type: String, required: true, index: true },
    text: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  // Indexes are created by `npx selfauth db migrate`, never when the server starts.
  { autoIndex: false, versionKey: false },
);

/** The notes collection, on the connection SelfAuth uses. */
export function noteModel(db: Connection) {
  return db.model("Note", noteSchema, "notes");
}
```

:::

For the Prisma version: `model Note` is how your code refers to it (`db.note`); `@@map("notes")` is the table's name in the database (lowercase plural, clear of SelfAuth's `auth_` tables); `ownerId` holds the id of the user who wrote the note; and `@@index([ownerId])` keeps "find this user's notes" fast, even with millions of rows.

::: warning MySQL: make `text` a `TEXT` column
On MySQL, Prisma turns `String` into `VARCHAR(191)`, and the notes routes accept up to 2000 characters. A longer note would fail with `Data too long for column 'text'`. Write the line as `text String @db.Text` on MySQL. SQLite doesn't accept `@db.Text`, and PostgreSQL already uses `TEXT`.
:::

## Generate, review and apply the migration

::: code-group

```bash [PostgreSQL, MySQL, SQLite]
npx selfauth db generate add_notes
```

```text [MongoDB]
MongoDB doesn't need a migration for a new collection. It appears the
first time you save a document. Skip to "Create the index" below.
```

:::

```text
  ✓ Created prisma/migrations/20261216083925_add_notes/migration.sql; review it, then run `selfauth db plan`.
```

Open the new file. It's plain SQL, so read it each time. This is SQLite's version; PostgreSQL writes `TIMESTAMP(3)` and a named primary key, and MySQL writes backquoted names:

```sql
-- CreateTable
CREATE TABLE "notes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "owner_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "notes_owner_id_idx" ON "notes"("owner_id");
```

The database hasn't changed yet: so far this is only a file. Review and apply it:

```bash
npx selfauth db plan
```

```text
Pending migrations (1):
  • 20261216083925_add_notes  (prisma/migrations/20261216083925_add_notes/migration.sql)
  ✓ Nothing here loses data or touches SelfAuth's tables.
```

```bash
npx selfauth db migrate
```

```text
  ✓ Migrations applied.
```

Finally, regenerate the Prisma client, so that your code knows about `db.note`:

```bash
npm run generate
```

If you skip this step, TypeScript reports that `note` doesn't exist on the client.

## Create the index (MongoDB)

Open `src/scripts/migrate.ts`. At the top, import your model:

```ts
import { noteModel } from "../db/notes.ts";
```

Then find the line `await createIndexes(store, rateLimits);` and add one below it:

```ts
await noteModel(connection).createIndexes();
```

Now `npx selfauth db migrate` creates your index along with SelfAuth's. Run it. Its message counts only SelfAuth's own indexes, so it can say `Every index already exists.` while it creates yours.

## Check it worked

```bash
npx selfauth db status
```

```text
  ✓ Database is up to date.
```

Start the server again with `npm run dev`.

## If something went wrong

- **`the SQLite database is locked`.** The server is still running. Stop it and run the command again.
- **`Property 'note' does not exist`** from TypeScript. Run `npm run generate` after the migration.
- **`No schema changes.`** from `db generate`. The schema file wasn't saved, or the model is already in an earlier migration.
- **You made a mistake in a migration you haven't applied yet.** Delete its folder under `prisma/migrations/`, fix the schema and generate it again. Once a migration has run anywhere, leave it unchanged and add a new one instead. [Chapter 8](./change-a-table) shows how.

Next: [Build the notes routes](./notes)
