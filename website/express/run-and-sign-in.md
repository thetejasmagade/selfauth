---
title: "2. Run it and sign in"
description: Start the Express server, then register, verify the email, sign in, call a protected endpoint and sign out with curl, with the real responses.
keywords: [npm run dev, register, verify email, login, curl, session cookie, csrf header, express]
---

# 2. Run it and sign in

In this chapter you start the server and act as a user with `curl`: register, verify the email, sign in, call a protected endpoint and sign out.

## Start the server

```bash
npm run dev
```

```text
Using SQLite (Prisma) store.
Listening on http://localhost:3000
```

Leave this terminal running and open a second one for the rest of the chapter. The server restarts by itself when you save a file, and it prints one line of JSON for each request it answers.

Check that it's alive:

```bash
curl localhost:3000/health
```

```json
{"status":"ok"}
```

## Act as a user

`curl` does what a browser would. Each request needs two things:

- **A cookie file.** After you sign in, the server sends a session cookie. `-b jar -c jar` makes curl keep it in a file called `jar` and send it back, like a browser does.
- **The CSRF header.** A request that changes something must carry `X-SelfAuth-CSRF: 1`, which another website can't add. [How it works](/start/how-it-works#the-terms-you-ll-meet) explains why.

Put both in a variable so you don't type them each time:

```bash
H=(-s -H 'Content-Type: application/json' -H 'X-SelfAuth-CSRF: 1' -b jar -c jar)
```

### Register

```bash
curl "${H[@]}" localhost:3000/auth/register \
  -d '{"email":"maya@example.com","password":"correct horse battery staple"}'
```

```json
{"status":"accepted"}
```

SelfAuth answers the same way whether or not the email already has an account, so nobody can use this form to find out who has registered.

### Verify the email

A new account has to confirm its email before it can sign in. Look at the server's terminal: SelfAuth printed the email there.

```text
[dev mail] to=maya@example.com kind=verification
Verify your email address
Open this link to verify your email address: http://localhost:5173/verify-email#token=2dyY9QRKONfzS2mUpuBS_scz9h3z5ow_yo6_5A7vg18
```

Try to sign in before you verify, to see what happens:

```bash
curl "${H[@]}" localhost:3000/auth/login \
  -d '{"email":"maya@example.com","password":"correct horse battery staple"}'
```

```json
{"error":{"code":"EMAIL_NOT_VERIFIED","message":"Please verify your email address before signing in.","requestId":"c3710211-d89e-44f7-9bc6-d38f101649e0"}}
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
{"user":{"id":"367e6843-ed55-40ec-89f3-6b3494711e9f","email":"maya@example.com","emailVerified":true,"state":"active","roles":["user"],"permissions":[]}}
```

Maya has the `user` role, which each new account gets. Her permissions list is empty for now. You fill it in [chapter 5](./permissions).

### Call a protected endpoint

The project comes with one endpoint of its own, `/api/hello`, which only signed-in users may call:

```bash
curl "${H[@]}" localhost:3000/api/hello
```

```json
{"hello":"maya@example.com","database":"connected"}
```

### Watch the CSRF check refuse a request

Sign out, but leave the CSRF header out on purpose:

```bash
curl -s -H 'Content-Type: application/json' -b jar -c jar -X POST localhost:3000/auth/logout
```

```json
{"error":{"code":"CSRF_FAILED","message":"Request origin could not be verified.","requestId":"6c121d24-db42-4605-a24d-34eedcb6c23d"}}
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
{"error":{"code":"UNAUTHENTICATED","message":"Authentication required.","requestId":"fa56af43-ebe1-4f6b-8350-29438367ebd6"}}
```

Each error has this shape: a `code` your code can check, a `message` for people, and a `requestId` that also appears in the server's log line for that request. The [error codes reference](/reference/errors) lists them all.

## If something went wrong

- **`curl: (7) Failed to connect`.** The server isn't running, or it runs on another port. Look at the first terminal.
- **`INVALID_CREDENTIALS`.** The email or the password doesn't match. SelfAuth doesn't say which, on purpose.
- **`TOKEN_INVALID` when verifying.** You copied only part of the token, or an older one. Each registration prints a new link.
- **`RATE_LIMITED`.** You tried to sign in too often. SelfAuth keeps the count in the database, so a restart doesn't reset it. Wait 15 minutes.

Next: [Find your way around](./project-tour)
