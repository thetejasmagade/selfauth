---
title: "11. Get ready for production"
description: Take a Flask (Python) SelfAuth project to production. Connect a real email provider, pick a production database, set the environment, run migrations as a deploy step, start the server and check the result.
keywords: [production, deploy, email provider, resend, create_mailer, APP_ENV, https, migrations, doctor, waitress, gunicorn, flask]
---

# 11. Get ready for production

In this chapter you prepare the notes app for real users. In production, the server refuses to start rather than run in an unsafe state: without a real email provider, without a database, or with an `http://` address. The steps below deal with each one.

Start by asking SelfAuth what's missing:

```bash
npx selfauth doctor
```

```text
  ⚠ no email provider yet: implement create_mailer in app/mailer.py before production
  • you changed 2 generated file(s): app/routes.py, selfauth.config.json
  • templates 0.23.3, spec 0.1, database sqlite

0 error(s), 1 warning(s).
```

## 1. Send real email

In development, emails are printed in the terminal. In production nobody reads that terminal, so verification and password reset emails would be lost. That's why the server won't start until you connect a provider:

```text
no email provider configured: implement create_mailer in app/mailer.py before running in production
```

Open `app/mailer.py`. A mailer is an object with one method, `send(message)`, that sends one message. This one is for [Resend](https://resend.com) and uses only Python's standard library. Replace the whole file with:

```python
"""The application's mailer."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

from .auth.mailer import DevConsoleMailer, EmailMessage, Mailer
from .config import Env

# A variable so a test can point it at a fake server.
RESEND_URL = "https://api.resend.com/emails"


class ResendMailer:
    def __init__(self, api_key: str, sender: str) -> None:
        self._api_key, self._sender = api_key, sender

    def send(self, message: EmailMessage) -> None:
        request = urllib.request.Request(
            RESEND_URL,
            data=json.dumps(
                # message.text already holds the sentence and the link.
                {"from": self._sender, "to": [message.to], "subject": message.subject, "text": message.text}
            ).encode(),
            headers={"Authorization": f"Bearer {self._api_key}", "Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=10):
                return
        except urllib.error.HTTPError as error:
            # Status only: never log the message, the link or the response body.
            raise RuntimeError(f"Resend rejected the email (HTTP {error.code})") from None
        except OSError:
            raise RuntimeError("could not reach Resend") from None  # never include the request: it holds the link


def create_mailer(env: Env) -> Mailer:
    api_key = os.environ.get("RESEND_API_KEY")
    sender = os.environ.get("MAIL_FROM")  # for example: "Notes <login@mail.example.com>"
    if not api_key:
        if env.production:
            raise RuntimeError("RESEND_API_KEY and MAIL_FROM are required in production")
        return DevConsoleMailer(production=False)  # development: print emails in the terminal
    if not sender:
        raise RuntimeError("MAIL_FROM is required when RESEND_API_KEY is set")
    return ResendMailer(api_key, sender)
```

In production it refuses to start without its two settings:

```text
RESEND_API_KEY and MAIL_FROM are required in production
```

In development, with no key set, it prints emails in the terminal as before. `MAIL_FROM` must be on a domain you've verified with Resend. Send yourself a test email before real users depend on it.

Resend is one choice among many. The [email providers section](/email/) has ready-made mailers for Postmark, SendGrid, Mailgun, Brevo and any SMTP server (including Amazon SES), a template for providers that aren't listed, and [a test](/email/testing) for your mailer.

## 2. Use a production database

SQLite is a single file on a single machine. That's fine for learning. In production you'll usually want PostgreSQL (or MySQL, or MongoDB): it survives the server being replaced, and several copies of your app can share it. To switch, create a new project with `--database postgresql` and move your code across: `app/notes.py` and `app/routes.py` work as they are, and your migrations need the PostgreSQL types from [chapter 6](./add-a-table).

Whatever you choose, **back up the database before every migration.** There's no undo, as [chapter 8](./change-a-table) explained.

## 3. Set the environment

Set these on your hosting platform, not in a file in your repository:

| Variable | Value |
| --- | --- |
| `APP_ENV` | `production`. This turns on the strict checks and the secure cookie. |
| `DATABASE_URL` | Your production database |
| `SELFAUTH_APP_BASE_URL` | Your site's public address, starting with `https://`. Email links point here. |
| `PORT` | Whatever your host expects. Many set it for you. |
| `RESEND_API_KEY`, `MAIL_FROM` | Your email provider's settings (these two are for Resend, as in step 1; [other providers use other names](/reference/environment#email-provider-variables)) |
| `SELFAUTH_CONFIG` | Only if `selfauth.config.json` isn't in the folder the server starts in |

Two more things in `selfauth.config.json`:

- **Behind a proxy or load balancer?** Almost every host puts one in front of you. Set `http.trustProxy` to `1`, so rate limits see your visitors' real addresses instead of the proxy's.
- **Frontend on a different domain from the API?** Read [Frontend deployment](/reference/frontend-deployment) first. The same-domain setup is simpler and safer.

## 4. Deploy

Each deploy runs these steps, in this order:

```bash
pip install -r requirements.txt   # what the server needs, without pytest
python -m app.cmd.migrate up      # apply new migrations
python -m app.cmd.seed            # write roles and permissions
python -m app.cmd.server          # start the server
```

Copy `selfauth.config.json` and `db/migrations/` to the server along with the `app/` folder: the server reads the first, and the migration step reads the second.

`python -m app.cmd.server` runs Waitress, a production web server, with 8 threads. If your platform prefers its own server, any WSGI server runs the app as `app.wsgi:app`, for example `waitress-serve --port 3000 app.wsgi:app` or `gunicorn app.wsgi:app`.

`python -m app.cmd.migrate up` applies migrations without the safety review, so do the review *before* deploying: run `npx selfauth db plan` against a copy of the production database, or as a step in your CI. Never let the server migrate itself on start. SelfAuth's code never does, and yours shouldn't either.

After the first deploy, register your own account, verify it, and make yourself an admin with `python -m app.cmd.create_admin you@example.com` on the server.

## 5. Check it worked

```bash
curl -i https://notes.example.com/health        # 200 {"status":"ok"}
curl -i https://notes.example.com/api/notes     # 401 UNAUTHENTICATED
```

Then, in a browser:

1. Register with a real address and check that the email arrives.
2. Sign in, and in the developer tools check the cookie: it should be called `__Host-session`, and be `Secure` and `HttpOnly`.
3. Save a note, sign in as another user and confirm you can't see it.

## Startup errors you might meet

| Message | Fix |
| --- | --- |
| `no email provider configured: implement create_mailer in app/mailer.py before running in production` | Step 1 |
| `RESEND_API_KEY and MAIL_FROM are required in production` | Set both (step 3) |
| `DATABASE_URL is required in production; the in-memory store loses all data on restart` | Set `DATABASE_URL` |
| `SELFAUTH_APP_BASE_URL must use https in production (SEC-HTTP-002)` | Use the `https://` address |
| `cannot read roles (did you run the migrations?): no such table: auth_roles` | Run `python -m app.cmd.migrate up`, then the seed |
| `role 'user' is missing in the database: run …` | Run `python -m app.cmd.seed` |
| `could not start on port 3000: [Errno 98] Address already in use` | Something else is using the port. Set `PORT`, or stop the other program. |
| `read selfauth.config.json: No such file or directory` | Start the server in the folder that has it, or set `SELFAUTH_CONFIG` |

## Before real users arrive

- Have someone you trust review the code: your routes especially, and the generated code if you can. SelfAuth hasn't had an independent audit yet.
- Watch for security fixes. `npx selfauth@latest diff` shows what a newer version would change, and `npx selfauth@latest upgrade` applies it without touching the files you've changed. See [upgrade](/reference/cli/upgrade).
- Keep `.env` out of git. It's already in `.gitignore`, along with `.venv/` and your SQLite files.

That's the guide. You've built and tested a small Python app with sign-in, permissions, an admin view and its own table. From here, the [reference](/reference/cli/) has every command, setting and error code, and [Troubleshooting](/help/troubleshooting) has the error messages people run into most.
