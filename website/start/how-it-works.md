---
title: How it works
description: What happens on each request in a SelfAuth app, from the session cookie to the permission check, when to use access tokens instead, and the terms you'll meet in the guides.
keywords: [how selfauth works, session cookie, access tokens, jwt, csrf, permissions, roles, rbac, request flow]
---

# How it works

You can follow the guides without reading this page. It explains what SelfAuth does with each request, so the guides' steps make sense when you reach them.

## One request, step by step

```mermaid
flowchart LR
  B["Browser or curl"] -->|"cookie + CSRF header"| M["SelfAuth middleware"]
  M -->|"finds the session"| S[("Database")]
  M --> G{"Route guard"}
  G -->|"allowed"| H["Your code"]
  G -->|"not signed in"| E1["401"]
  G -->|"missing permission"| E2["403"]
```

1. **The browser sends a cookie.** When someone signs in, SelfAuth stores a session in your database and gives the browser a cookie holding a random id. The cookie is `HttpOnly`, so JavaScript on the page can't read it.
2. **The middleware finds the session.** On each request it looks the session up, checks that it hasn't expired, and loads the user with their roles and permissions.
3. **A guard checks the route.** Each of your routes says who may call it: anyone, any signed-in user, or users with a given permission. A visitor who isn't signed in gets `401`, and a user without the permission gets `403`.
4. **Your code runs.** By the time your handler runs, SelfAuth knows the user, and your code reads their id from the request context.

SelfAuth denies by default. A protected route has to name a guard that allows the request, such as "any signed-in user" or a permission. A protected route with no such guard refuses everyone with `403`, so a forgotten check fails closed.

## Cookies or tokens

Browsers use the session cookie. The generated Vue, React and Next.js frontends use it, and so should any web app you build yourself: the page's JavaScript can't read the cookie, so a script injected into the page can't steal it.

A mobile app, a desktop app or another server has no cookie jar to rely on. For those, you can turn on access tokens with `selfauth init --tokens`. The client signs in at `POST /auth/token` and gets a short-lived JWT access token (5 minutes by default) and a refresh token. It sends the access token in an `Authorization: Bearer` header, and the same guards check it. Tokens stay off unless you turn them on, and token sign-in refuses browser requests unless you list the browser's origin.

Your guide's "Use tokens from a mobile app or another service" chapter walks through it, for example [the Express one](/express/tokens). [Verify tokens in another service](/reference/verify-tokens) covers checking a token somewhere else.

## The terms you'll meet

**Session.** A record in your database that says "this browser belongs to this user until this time". Signing out deletes it.

**Permission.** The name of one thing a user can do, such as `notes.create`. You choose the names, and the convention is `thing.action`.

**Role.** A named set of permissions, such as `user` or `admin`. Users get roles, and roles hold permissions. Each new account gets the `user` role, unless you change `authorization.defaultRoles`.

**CSRF.** Cross-site request forgery: another website makes your browser send a request to your app, with your cookie attached. SelfAuth refuses requests from origins you didn't trust. It also requires a header, `X-SelfAuth-CSRF: 1`, on each request that changes something, and another website can't add that header. The generated frontends send it for you.

**Migration.** A file that changes your database, such as one that creates a table. The migrations live in your project, and you apply them with `selfauth db migrate`. The server doesn't change the database by itself when it starts.

**Seed.** Writing the roles and permissions from your configuration file into the database. Run it again after you change them.

## The security defaults

- Passwords are hashed with Argon2id. A password must have at least 8 characters by default (`authentication.password.minLength`), and SelfAuth refuses common ones from a list it ships with.
- Sign-in, registration, password changes and password-reset requests are rate limited per account and per client address.
- Sign-in, password-reset requests and, by default, registration answer the same way whether or not an email has an account, so nobody can probe for accounts.
- The server checks every route you protect. Hiding a button in the frontend tidies the screen and protects nothing.

To see where these files sit in a project, read your guide's "Find your way around" chapter, for example [the Express one](/express/project-tour). Ready to build? [Pick your stack](./pick-your-stack).
