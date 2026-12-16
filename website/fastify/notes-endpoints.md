---
title: "7. Build the notes endpoints"
description: Write the notes endpoints for a Fastify SelfAuth project, save a note, list your own notes and an admin-only list of everyone's, each guarded by a permission, and try them as a user and as an admin.
keywords: [requirePermission, fastify router, prisma create, findMany, ownership, admin endpoint, view_any, 403]
---

# 7. Build the notes endpoints

In this chapter you use the permissions from chapter 5 and the table from chapter 6 to write the notes endpoints, then try them as Maya and as Sam. The four endpoints use two kinds of guard:

| Endpoint | Guard | Does |
| --- | --- | --- |
| `POST /api/notes` | `requirePermission("notes.create")` | Saves a note for the signed-in user |
| `GET /api/notes` | `requirePermission("notes.view")` | Lists *your own* notes |
| `GET /api/notes/:id` | `authorizeResource("notes.view", …)` | Reads one note, if it's yours (or you're an admin) |
| `GET /api/admin/notes` | `requirePermission("notes.view_any")` | Lists *everyone's* notes, for admins |

`requirePermission` checks one thing: does this user have the permission? That covers saving a note or listing your own. `GET /api/notes/:id` needs more, because Maya has `notes.view` but must not read Sam's note by guessing its id. `authorizeResource` also checks that this particular note is hers.

## Write them

Create a new file for them, so `src/routes/index.ts` stays short. Each route gets its guard in `preHandler`, as in chapter 4:

::: code-group

```ts [PostgreSQL, MySQL, SQLite: src/routes/notes.ts]
import type { FastifyInstance } from "fastify";
import { ownershipPolicy, type Auth } from "../auth/index.ts";
import type { Database } from "../db/store.ts";
import { HttpError } from "../http/errors.ts";

export function mountNotes(app: FastifyInstance, auth: Auth, db: Database): void {
  // How SelfAuth finds a note and its owner, for authorizeResource below.
  auth.policies.register(
    "note",
    ownershipPolicy(async (id) => {
      const note = await db.note.findUnique({ where: { id } });
      return note ? { type: "note", id: note.id, ownerId: note.ownerId } : null;
    }),
  );

  // Save a note for the signed-in user.
  app.post("/api/notes", { preHandler: auth.requirePermission("notes.create") }, async (req, reply) => {
    const text = (req.body as { text?: unknown } | undefined)?.text;
    if (typeof text !== "string" || text.trim() === "" || text.length > 2000) {
      throw new HttpError(400, "VALIDATION_FAILED", "text is required, at most 2000 characters.");
    }
    const note = await db.note.create({ data: { ownerId: auth.context(req)!.userId, text } });
    return reply.status(201).send({ note });
  });

  // The signed-in user's own notes, newest first.
  app.get("/api/notes", { preHandler: auth.requirePermission("notes.view") }, async (req) => {
    const notes = await db.note.findMany({
      where: { ownerId: auth.context(req)!.userId },
      orderBy: { createdAt: "desc" },
    });
    return { notes };
  });

  // One note: its owner, or anyone with notes.view_any.
  const noteId = (req: { params: unknown }) => ({ type: "note", id: (req.params as { id: string }).id });
  app.get("/api/notes/:id", { preHandler: auth.authorizeResource("notes.view", noteId) }, async (req) => {
    const note = await db.note.findUnique({ where: { id: (req.params as { id: string }).id } });
    return { note };
  });

  // Admins only: everyone's notes.
  app.get("/api/admin/notes", { preHandler: auth.requirePermission("notes.view_any") }, async () => {
    return { notes: await db.note.findMany({ orderBy: { createdAt: "desc" } }) };
  });
}
```

```ts [MongoDB: src/routes/notes.ts]
import type { FastifyInstance } from "fastify";
import { isValidObjectId } from "mongoose";
import { ownershipPolicy, type Auth } from "../auth/index.ts";
import type { Database } from "../db/store.ts";
import { noteModel } from "../db/notes.ts";
import { HttpError } from "../http/errors.ts";

export function mountNotes(app: FastifyInstance, auth: Auth, db: Database): void {
  const Note = noteModel(db);

  // How SelfAuth finds a note and its owner, for authorizeResource below.
  auth.policies.register(
    "note",
    ownershipPolicy(async (id) => {
      if (!isValidObjectId(id)) return null; // a malformed id means "not found"
      const note = await Note.findById(id).lean();
      return note ? { type: "note", id, ownerId: note.ownerId } : null;
    }),
  );

  // Save a note for the signed-in user.
  app.post("/api/notes", { preHandler: auth.requirePermission("notes.create") }, async (req, reply) => {
    const text = (req.body as { text?: unknown } | undefined)?.text;
    if (typeof text !== "string" || text.trim() === "" || text.length > 2000) {
      throw new HttpError(400, "VALIDATION_FAILED", "text is required, at most 2000 characters.");
    }
    const note = await Note.create({ ownerId: auth.context(req)!.userId, text });
    return reply.status(201).send({ note });
  });

  // The signed-in user's own notes, newest first.
  app.get("/api/notes", { preHandler: auth.requirePermission("notes.view") }, async (req) => {
    const notes = await Note.find({ ownerId: auth.context(req)!.userId }).sort({ createdAt: -1 }).lean();
    return { notes };
  });

  // One note: its owner, or anyone with notes.view_any.
  const noteId = (req: { params: unknown }) => ({ type: "note", id: (req.params as { id: string }).id });
  app.get("/api/notes/:id", { preHandler: auth.authorizeResource("notes.view", noteId) }, async (req) => {
    const note = await Note.findById((req.params as { id: string }).id).lean();
    return { note };
  });

  // Admins only: everyone's notes.
  app.get("/api/admin/notes", { preHandler: auth.requirePermission("notes.view_any") }, async () => {
    return { notes: await Note.find().sort({ createdAt: -1 }).lean() };
  });
}
```

:::

Then connect them in `src/routes/index.ts`. Import the function at the top:

```ts
import { mountNotes } from "./notes.ts";
```

And call it at the end of `mountRoutes`:

```ts
// The notes need a database. Without one (the in-memory store) they are left out.
if (db) mountNotes(app, auth, db);
```

## What makes this safe

- **The owner comes from the session.** `auth.context(req)!.userId` is the signed-in user, worked out on the server. Taking an owner id from the request body would let anyone save notes as someone else.
- **The database filters the list.** `where: { ownerId: … }` asks for this user's notes only, so no other user's note ever reaches your code.
- **`authorizeResource` checks the one record.** It finds the note with the function you registered under `"note"`. It allows the request when the user has `notes.view` and owns the note, or has `notes.view_any`. That rule lets the single-note endpoint and the admin list share one permission.

## Try it as Maya

The server restarts when you save. Make sure Maya is signed in (`H` from chapter 5), then save two notes:

```bash
curl "${H[@]}" localhost:3000/api/notes -d '{"text":"Buy milk"}'
curl "${H[@]}" localhost:3000/api/notes -d '{"text":"Call the dentist"}'
```

```json
{"note":{"id":"0b9c3fc1-…","ownerId":"e930577e-…","text":"Buy milk","createdAt":"2026-11-19T09:06:38.209Z"}}
{"note":{"id":"402e7984-…","ownerId":"e930577e-…","text":"Call the dentist","createdAt":"2026-11-19T09:06:38.225Z"}}
```

List them:

```bash
curl "${H[@]}" localhost:3000/api/notes
```

```json
{"notes":[{"id":"402e7984-…","text":"Call the dentist",…},{"id":"0b9c3fc1-…","text":"Buy milk",…}]}
```

Now try the admin list:

```bash
curl "${H[@]}" localhost:3000/api/admin/notes
```

```json
{"error":{"code":"FORBIDDEN","message":"You do not have permission to perform this action.","requestId":"c5e3fb76-…"}}
```

Maya isn't an admin, so she's refused.

## Read one note

Copy the `id` of one of Maya's notes from the list above (on MongoDB the field is `_id`) and read it:

```bash
curl "${H[@]}" localhost:3000/api/notes/0b9c3fc1-1605-4538-afbc-d2af200bcc5f
```

```json
{"note":{"id":"0b9c3fc1-…","ownerId":"e930577e-…","text":"Buy milk","createdAt":"2026-11-19T09:06:38.209Z"}}
```

Now ask for an id that doesn't exist:

```bash
curl "${H[@]}" localhost:3000/api/notes/does-not-exist
```

```json
{"error":{"code":"NOT_FOUND","message":"Not found.","requestId":"defe3ce7-…"}}
```

You'll try someone else's note in a moment. It gives exactly the same answer.

## Try it as Sam

Sam (`A`) saves a note of his own, then lists notes:

```bash
curl "${A[@]}" localhost:3000/api/notes -d '{"text":"Sam was here"}'
curl "${A[@]}" localhost:3000/api/notes
```

```json
{"notes":[{"id":"3a9e05f8-…","ownerId":"4b7d469a-…","text":"Sam was here",…}]}
```

Only his own note, even though he's an admin. Now swap: Maya asks for Sam's note, using the `id` from his list:

```bash
curl "${H[@]}" localhost:3000/api/notes/3a9e05f8-460b-4d83-a906-170f557f1957
```

```json
{"error":{"code":"NOT_FOUND","message":"Not found.","requestId":"cd5b4a18-…"}}
```

Maya gets `NOT_FOUND`, the same answer as for an id that doesn't exist, so she can't tell that the note exists. A `FORBIDDEN` answer would confirm that the id is real. Sam holds `notes.view_any`, so he can read Maya's note at `/api/notes/<her id>`.

`/api/notes` always lists the caller's own notes. Sam sees everyone's in the admin list:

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

- **`NOT_FOUND` for every notes URL.** `mountNotes` isn't being called. Check the two lines in `src/routes/index.ts`, and that `DATABASE_URL` is set in `.env`: without a database, the notes are left out.
- **`FST_ERR_DUPLICATED_ROUTE` when the server starts.** A route like `/api/notes` is defined twice, perhaps once in `index.ts` and once in `notes.ts`. Keep one.
- **`NOT_FOUND` for every single note, even your own.** The `"note"` in `auth.policies.register("note", …)` must match the `type: "note"` in `authorizeResource`, exactly.
- **`policy for 'note' already registered`.** `mountNotes` is called twice. Call it once, in `mountRoutes`.
- **`FORBIDDEN` for Maya on `/api/notes`.** The permissions aren't in the database. Run `npm run db:seed` (chapter 5).
- **`Unknown permission 'notes.craete'` when the server starts.** The permission in `requirePermission(...)` is misspelled, or missing from `selfauth.config.ts`. SelfAuth stops at start-up, so a typo can't lock everyone out without anyone noticing.
- **`INTERNAL_ERROR`, and the server's terminal says the table `notes` does not exist.** The migration didn't run. Run `npx selfauth db migrate`.

Next: [Change a table later](./change-a-table)
