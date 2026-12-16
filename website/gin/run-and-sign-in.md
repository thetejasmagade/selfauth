---
title: "2. Run it and sign in"
description: Start the Gin server, then register, verify the email, sign in, call a protected endpoint and sign out with curl, with the real responses.
keywords: [go run, gin, register, verify email, login, curl, session cookie, csrf header]
---

# 2. Run it and sign in

In this chapter you start the server and act as a user with `curl`: register, verify the email, sign in, call a protected endpoint and sign out.

## Start the server

With your settings loaded (chapter 1):

```bash
go run ./cmd/server
```

```text
2026/12/16 11:02:59 Using sqlite store.
2026/12/16 11:02:59 Listening on http://localhost:3000
```

The first start compiles the server, which takes a while. Leave this terminal running and open a second one for the rest of the chapter. Go doesn't restart by itself when you change a file, unlike the Node backends: press Ctrl+C and run `go run ./cmd/server` again after each change.

Check it's alive:

```bash
curl localhost:3000/health
```

```json
{"status":"ok"}
```

## Be a user for a few minutes

You'll use `curl` to do what a browser would. Every request needs two things:

- **A cookie file.** After you sign in, the server sends a session cookie. `-b jar -c jar` makes curl keep it in a file called `jar` and send it back, like a browser does.
- **The CSRF header.** Requests that change something must carry `X-SelfAuth-CSRF: 1`. It shows the request came from your own app and not from another website. [How it works](/start/how-it-works) explains why.

Put those options in a variable so you don't type them each time:

```bash
H=(-s -H 'Content-Type: application/json' -H 'X-SelfAuth-CSRF: 1' -b jar -c jar)
```

::: tip On Windows
These commands are written for bash. On Windows, run them in Git Bash, which comes with [Git for Windows](https://git-scm.com/download/win). In PowerShell, call `curl.exe` (not `curl`, which is a different command there) and write the options out in each command.
:::

### Register

```bash
curl "${H[@]}" localhost:3000/auth/register \
  -d '{"email":"maya@example.com","password":"correct horse battery staple"}'
```

```json
{"status":"accepted"}
```

The answer is the same whether or not the email already has an account, so nobody can use it to find out who's registered.

### Verify the email

A new account has to confirm its email before it can sign in. Look at the server's terminal: SelfAuth printed the email there.

```text
[dev mail] to=maya@example.com kind=verification
Verify your email address
Open this link to verify your email address: http://localhost:5173/verify-email#token=-lTTHdiNdyM0GRMB76HyZukeiUVZm7okw-C2T91RyKI
```

Try to sign in before you verify, to see what happens:

```bash
curl "${H[@]}" localhost:3000/auth/login \
  -d '{"email":"maya@example.com","password":"correct horse battery staple"}'
```

```json
{"error":{"code":"EMAIL_NOT_VERIFIED","message":"Please verify your email address before signing in.","requestId":"9666fa3e-abf9-48d8-8dfa-4247185c240b"}}
```

Copy your own token, everything after `token=`, and send it:

```bash
curl "${H[@]}" localhost:3000/auth/email/verify -d '{"token":"PASTE_YOUR_TOKEN"}'
```

```json
{"status":"verified"}
```

::: details Set up a real email provider already?
Then the email arrives in the inbox of the address you registered, so register with an address you can read instead of `maya@example.com`. The link in it ends in `#token=…`. If nothing arrives, check your spam folder, then your provider's dashboard, which lists each message it received.
:::

### Sign in

```bash
curl "${H[@]}" localhost:3000/auth/login \
  -d '{"email":"maya@example.com","password":"correct horse battery staple"}'
```

```json
{"user":{"id":"b55853b6-e94d-461c-83c3-3496ab2fd35f","email":"maya@example.com","emailVerified":true,"state":"active","roles":["user"],"permissions":[]}}
```

Maya has the `user` role, which each new account gets. Her permissions list is empty for now. You fill it in [chapter 5](./permissions).

### Call a protected endpoint

The project comes with one endpoint of its own, `/api/hello`, which only signed-in users may call:

```bash
curl "${H[@]}" localhost:3000/api/hello
```

```json
{"database":"connected","hello":"maya@example.com"}
```

Gin writes the fields of a response in alphabetical order, so `database` comes first.

### Watch the CSRF check refuse a request

Sign out, but leave the CSRF header out on purpose:

```bash
curl -s -H 'Content-Type: application/json' -b jar -c jar -X POST localhost:3000/auth/logout
```

```json
{"error":{"code":"CSRF_FAILED","message":"Request origin could not be verified.","requestId":"715cd33b-09a4-42f7-bc72-966319fe2677"}}
```

This check covers each `POST`, `PUT`, `PATCH` and `DELETE` in your app, including the endpoints you'll write. Now sign out properly:

```bash
curl "${H[@]}" -X POST localhost:3000/auth/logout -o /dev/null -w '%{http_code}\n'
```

```text
204
```

## Check it worked

With the session gone, `/api/hello` refuses you:

```bash
curl "${H[@]}" localhost:3000/api/hello
```

```json
{"error":{"code":"UNAUTHENTICATED","message":"Authentication required.","requestId":"b8110559-a450-4bc0-bb71-2fec2d519deb"}}
```

Each error has this shape: a `code` your code can check, a `message` for people, and a `requestId` that also appears in the server's log line for that request. The [error codes reference](/reference/errors) lists them all.

## If something went wrong

- **`curl: (7) Failed to connect`.** The server isn't running, or it runs on another port. Look at the first terminal.
- **`invalid environment: SELFAUTH_APP_BASE_URL is required (used to build email links)`** when the server starts. The settings aren't loaded in this terminal. Run `set -a; source .env; set +a` (chapter 1) and start it again.
- **`could not start on port 3000: listen tcp :3000: bind: address already in use`.** Another program, perhaps an earlier server, is using the port. Stop it, or set `PORT` to another number.
- **`INVALID_CREDENTIALS`.** The email or the password doesn't match. SelfAuth doesn't say which, on purpose.
- **`TOKEN_INVALID` when verifying.** You copied only part of the token, or an older one. Each registration prints a new link.
- **`RATE_LIMITED`.** You tried to sign in too often. SelfAuth keeps the count in the database, so a restart doesn't reset it. Wait 15 minutes.

::: tip Does your project have a frontend?
This chapter uses curl. If you created the project with a frontend, you can [open it in the browser](./try-the-frontend) instead.
:::

Next: [Find your way around](./project-tour)
