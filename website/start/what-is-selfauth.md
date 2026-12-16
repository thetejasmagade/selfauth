---
title: What is SelfAuth?
description: SelfAuth writes sign-up, sign-in, sessions, roles and permissions into your own project as ordinary code you can read and change. What you get, what you don't, and how far to trust it.
keywords: [what is selfauth, code generator, authentication, authorization, self-hosted auth]
---

# What is SelfAuth?

Almost every app needs the same risky pieces. People sign up, confirm their email, sign in, stay signed in, reset a forgotten password, and see only what they're allowed to see. A small mistake in any of them can let someone take over an account.

SelfAuth writes those pieces for you. You run `selfauth init` once, and it puts the code into a new project: the sign-in routes, the session handling, password hashing, the database tables and, if you ask for them, the sign-in pages for Vue, React or Next.js. For a project you already have, `selfauth add` does the same for Express and Fastify.

## Code, not a service

You don't sign up for anything. SelfAuth has no server, no account and no API key. After `selfauth init`, the files sit in your repository like the rest of your code. You can open `src/auth/core/service.ts` and read what happens when someone signs in, step by step. If SelfAuth disappeared tomorrow, your app would keep running.

The code is yours to maintain, and SelfAuth helps with that. `selfauth upgrade` brings in fixes from a newer version and leaves the files you edited alone. For each file you edited it writes the new version next to yours, as `<file>.selfauth-new`, and you merge what you want.

## What you get

- Sign-up with email verification, sign-in and sign-out
- Sessions stored in your database and carried by a cookie that the page's JavaScript can't read
- Password reset and password change, a list of your active sessions, and signing out everywhere at once
- Roles and permissions, checked on the server on every request
- Protection against cross-site request forgery, and rate limits against password guessing
- An `admin` role, with routes for suspending users and assigning their roles
- Access tokens (JWT) for mobile apps and other services, off until you turn them on
- Database migrations, and tests for the wiring

You choose the backend (Express, Fastify, Next.js, Gin or Flask) and the database (PostgreSQL, MySQL, SQLite or MongoDB). A frontend is optional: Vue, React or Next.js.

## What you don't get

Sign-in uses an email address and a password. SelfAuth doesn't do OAuth or "Sign in with Google", multi-factor authentication or passkeys. It can't make your app an identity provider for other apps, either: the access tokens serve your own API, and they aren't OpenID Connect.

Email delivery is also yours to set up. The generated code calls a `createMailer()` function, and in production the server refuses to start until you connect a provider. [Send real email](/email/) shows how for Resend, Postmark, SendGrid, Mailgun, Brevo and SMTP.

Your app's own features stay yours too: the notes, orders or invoices your users work with. The guides show you how to build them on top of SelfAuth, with your own tables, routes and permission checks.

## How far to trust it

SelfAuth follows a written specification. Every backend runs the same 90 conformance cases against every database it supports, plus 29 cases for the optional access tokens. The cases cover account enumeration, session fixation, CSRF, rate limits, forged tokens and permission checks. A change that breaks one fails CI.

The specification also defines a production profile: the cases above, plus items a person has to review and sign off, such as the HTTPS and deployment rules in the docs. Express, Fastify and Next.js claim that profile on PostgreSQL. Gin and Flask don't claim it yet, and neither do the other databases.

The project assessed all of this itself. No independent security audit has happened yet, and SelfAuth is at version `0.x`, so a minor release can change the generated code. Have someone you trust review the code before real users depend on it. The [changelog](/resources/changelog) lists every change.

## Next

[Pick your stack](./pick-your-stack), then follow the guide for your backend. To see what happens on each request first, read [How it works](./how-it-works). If you'd rather have an AI agent do the setup, read [Use with an AI agent](/ai/).
