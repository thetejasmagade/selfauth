---
title: "4. Add endpoints"
description: Add your own Flask endpoints next to SelfAuth, one anyone can call and one only signed-in users can call, read the request body safely and return errors in the standard format.
keywords: [flask route, add endpoint, require_auth, auth.context, httpx.body, AuthError, VALIDATION_FAILED, public route]
---

# 4. Add endpoints

In this chapter you add two endpoints of your own: one anyone can call, and one that reads what a signed-in user sends. Your endpoints go in `app/routes.py`. Open it. Inside `register` there's one endpoint so far:

```python
@app.get("/api/hello")
@auth.require_auth
def hello():
    database = "connected" if db.sql is not None or db.mongo is not None else "in-memory"
    return jsonify({"hello": auth.context().user.email, "database": database})
```

Two parts to notice:

- **`@auth.require_auth`** is a *guard*. It runs before your function and answers `401` if nobody's signed in, so your function only runs for signed-in users. It goes **below** `@app.get(...)`. Put it above and Flask registers the function without the guard, and anyone can call it.
- **`auth.context()`** tells you who's calling: `.user_id`, `.user.email` and `.roles`, and `.has("notes.view")` checks a permission. SelfAuth works it out on the server from the session, so the caller can't fake it. In a route without a guard it's `None` when nobody's signed in.

## A public endpoint

Some endpoints don't need anyone to be signed in, like a status page. Leave the guard out. Add this inside `register`, above `/api/hello`:

```python
# Anyone can call this one.
@app.get("/api/about")
def about():
    return jsonify({"app": "notes", "version": 1})
```

Save, stop the server with Ctrl+C and start it again with `python -m app.cmd.server`. Try it without signing in:

```bash
curl localhost:3000/api/about
```

```json
{"app":"notes","version":1}
```

## An endpoint that reads what you send

Now one that takes a message in the request body and sends it back with your email. Add two imports at the top of the file, next to the others:

```python
from . import httpx
from .auth import errors
```

Then add the endpoint at the end of `register`:

```python
# Only signed-in users, with what they sent.
@app.post("/api/echo")
@auth.require_auth
def echo():
    message = httpx.body().get("message")
    if not isinstance(message, str) or len(message) > 200:
        raise errors.AuthError(errors.VALIDATION_FAILED, "message must be text, at most 200 characters.")
    return jsonify({"from": auth.context().user.email, "message": message})
```

Never trust the body. Anyone can send anything, so check the type and the size before you use it. `httpx.body()` is the JSON body as a dictionary, already size-limited and parsed by SelfAuth. `isinstance` checks that the value is text. Raising `errors.AuthError` gives the caller the same error format SelfAuth uses everywhere, with the matching status: `400` for `VALIDATION_FAILED`.

Restart the server, sign in again (the commands are in [chapter 2](./run-and-sign-in)), then:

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
{"error":{"code":"VALIDATION_FAILED","message":"message must be text, at most 200 characters.","requestId":"9494db77-3323-4090-87a3-633441a5829d"}}
```

And call it without a session. Here that means without `-b jar`:

```bash
curl -s -H 'Content-Type: application/json' -H 'X-SelfAuth-CSRF: 1' localhost:3000/api/echo -d '{"message":"hi"}'
```

```json
{"error":{"code":"UNAUTHENTICATED","message":"Authentication required.","requestId":"cc961979-2b73-4dd2-9211-49b971116a8f"}}
```

## Things to keep in mind

- **Every endpoint that changes something needs the CSRF header.** That's already true for `/api/echo`. A `POST` without `X-SelfAuth-CSRF: 1` is refused before your code runs. The generated React and Vue clients send it for you.
- **Put routes under `/api`.** With a frontend, the development server forwards `/api` and `/auth` to Flask, so these paths work from the browser without extra setup.
- **Errors you didn't plan for** need no handling of your own. An exception that isn't an `AuthError` becomes a `500` with code `INTERNAL_ERROR`. The details go to the server log, never to the caller.
- **Want every route in a group guarded?** `auth.protected(app, "/api/admin")` gives you a group where a route without a permission guard is refused rather than open. You'll use it for the notes in [chapter 7](./notes).
- **When the file grows,** move groups of routes into their own modules next to `routes.py`. You'll do that for the notes in chapter 7 too.

## If something went wrong

- **`NOT_FOUND`.** The path is wrong, or the server is still running the old code. Stop it and start it again.
- **`CSRF_FAILED`.** The request is a `POST` and the header is missing. Did you use `"${H[@]}"`?
- **`INTERNAL_ERROR`, and the server log says `name 'httpx' is not defined`** (or `errors`). Add the two imports at the top of the file.
- **The endpoint answers without anyone signed in.** `@auth.require_auth` is above `@app.get(...)`. Swap the two lines.
- **`INTERNAL_ERROR` from a route without a guard.** The route uses `auth.context().user` while nobody is signed in, so `auth.context()` is `None`. Add `@auth.require_auth`.

Next: [Add permissions](./permissions)
