---
title: "4. Add endpoints"
description: Add your own Fastify endpoints next to SelfAuth, one anyone can call and one only signed-in users can call, read the request body safely and return errors in the standard format.
keywords: [fastify route, add endpoint, preHandler, requireAuth, auth.context, HttpError, validation, public route]
---

# 4. Add endpoints

In this chapter you add two endpoints of your own: one anyone can call, and one that reads what a signed-in user sends. Your endpoints go in `src/routes/index.ts`. Open it. It has one endpoint so far:

```ts
app.get("/api/hello", { preHandler: auth.requireAuth }, async (req) => {
  return { hello: auth.context(req)!.user.email, database: db ? "connected" : "in-memory" };
});
```

Three parts to notice:

- **`preHandler: auth.requireAuth`** is a *guard*. Fastify runs it before your function, and it answers `401` if nobody's signed in, so your function runs only for signed-in users.
- **`auth.context(req)`** tells you who's calling: `.userId`, `.user.email`, `.roles` and `.permissions`. SelfAuth works it out on the server from the session, so the caller can't fake it.
- **Whatever you return** goes out as JSON. You need `reply.code(...)` only for a status other than `200`.

Keep your routes under `/api`: with a frontend, its development server forwards `/api` and `/auth` to Fastify, so these paths work from the browser without extra setup.

## A public endpoint

Some endpoints don't need a signed-in user, such as a status page. Leave the guard out. Add this above `/api/hello`:

```ts
// Anyone can call this one.
app.get("/api/about", async () => {
  return { app: "notes", version: 1 };
});
```

Save. The server restarts by itself and prints `Restarting 'src/server.ts'`. Try the endpoint without signing in:

```bash
curl localhost:3000/api/about
```

```json
{"app":"notes","version":1}
```

## An endpoint that reads what you send

Now one that takes a message in the request body and sends it back with your email. First import `HttpError` at the top of the file:

```ts
import { HttpError } from "../http/errors.ts";
```

Then add the endpoint below `/api/hello`:

```ts
// Only signed-in users, with what they sent.
app.post("/api/echo", { preHandler: auth.requireAuth }, async (req) => {
  const message = (req.body as { message?: unknown } | undefined)?.message;
  if (typeof message !== "string" || message.length > 200) {
    throw new HttpError(400, "VALIDATION_FAILED", "message must be text, at most 200 characters.");
  }
  return { from: auth.context(req)!.user.email, message };
});
```

Anyone can send anything in a body, so check the type and the size before you use it. Reading the body as `unknown` makes TypeScript insist on that check. An `HttpError` gives the caller the same error format SelfAuth uses, and the caller never sees a stack trace.

::: tip The CSRF header and the content type
`/api/echo` is a `POST`, so SelfAuth refuses it before your code runs unless the request carries `X-SelfAuth-CSRF: 1`. That's why `H` includes the header. The generated React and Vue clients send it for you. Fastify also refuses a body sent without `Content-Type: application/json`, with `VALIDATION_FAILED`.
:::

Sign in again (the commands are in [chapter 2](./run-and-sign-in)), then:

```bash
curl "${H[@]}" localhost:3000/api/echo -d '{"message":"hi there"}'
```

```json
{"from":"maya@example.com","message":"hi there"}
```

## Check it worked

Send something that isn't text:

```bash
curl "${H[@]}" localhost:3000/api/echo -d '{"message":42}'
```

```json
{"error":{"code":"VALIDATION_FAILED","message":"message must be text, at most 200 characters.","requestId":"42914e74-c33f-47fe-902a-1b54bf3fc0df"}}
```

And call it without a session. Here that means without `-b jar`:

```bash
curl -s -H 'Content-Type: application/json' -H 'X-SelfAuth-CSRF: 1' localhost:3000/api/echo -d '{"message":"hi"}'
```

```json
{"error":{"code":"UNAUTHENTICATED","message":"Authentication required.","requestId":"22d5a85d-d61c-46b4-9d90-19c10e955d51"}}
```

## Guard a whole group of routes

`auth.protectedRoutes(app, "/api/admin")` gives you a set of routes that SelfAuth denies unless a guard allows each one. A route you forget to guard is refused, not open. The [server API reference](/reference/server-typescript) shows it.

## If something went wrong

- **`NOT_FOUND`.** The path is wrong, or the file didn't save. Check the server's terminal for `Restarting 'src/server.ts'`.
- **`CSRF_FAILED`.** The request is a `POST` and the header is missing. Did you use `"${H[@]}"`?
- **`HttpError is not defined`.** Add the import at the top of the file.
- **`VALIDATION_FAILED` with `Content-Type must be application/json.`** The request has no JSON content type. `H` sets it.

When `src/routes/index.ts` grows, move groups of routes into their own files. You do that for the notes in [chapter 7](./notes-endpoints).

Next: [Add permissions](./permissions)
