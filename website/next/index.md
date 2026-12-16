---
title: Next.js guide
description: Build a small notes app with Next.js and SelfAuth from start to finish. Create the project, sign in, add route handlers, permissions, an admin view, a database table with migrations, a page, tests and a production setup. Pages and API in one app.
keywords: [next.js, nextjs authentication, app router, route handlers, selfauth tutorial, notes app, next.js permissions, prisma migrations]
---

# Next.js guide

In this guide you build a small notes app on Next.js. Maya signs up, saves notes and reads her own. Sam is an admin and can read everyone's. The pages and the API live in one Next.js app, the way most Next.js projects are built. On the way you use every part of SelfAuth you'll need in a real project: sign-in, guards, permissions, your own table and its migrations, a page, tests and a production setup.

Plan for an afternoon. Each chapter builds on the one before and ends with a way to check that it worked, so do them in order:

1. [Create your project](./create-project)
2. [Run it and sign in](./run-and-sign-in)
3. [Find your way around](./project-tour)
4. [Add API routes](./endpoints)
5. [Add permissions](./permissions)
6. [Add a table](./add-a-table)
7. [Build the notes routes](./notes)
8. [Change a table later](./change-a-table)
9. [Add a page for the notes](./frontend-page)
10. [Test your routes](./tests)
11. [Get ready for production](./production)

## Before you start

You need Node.js 22.18 or newer (`node --version` tells you) and a terminal. The guide uses SQLite, which needs nothing else installed. Where PostgreSQL, MySQL or MongoDB need something different, a box or a tab shows it.

The `curl` commands are written for bash. On Windows, run them in Git Bash, which comes with [Git for Windows](https://git-scm.com/download/win).

New to sessions and permissions? [How it works](/start/how-it-works) explains the terms in a few minutes.

## Not following the whole guide?

These pages stand on their own. Each one says which chapters to do first.

- [Use the pages with another backend](./with-another-backend): your API is Express, Fastify, Gin or Flask, and you want Next.js pages in front of it.
- [Connect your own frontend](./use-your-own-frontend): you have an API from `--frontend none` and a frontend of your own.
- [Use tokens from a mobile app or another service](./tokens): something other than a browser calls your API.

## How SelfAuth fits into Next.js

Next.js has two kinds of files that matter here. **Pages** are `page.tsx` files that draw what people see. **Route handlers** are `route.ts` files that answer HTTP requests, which is where an API lives. SelfAuth puts its code in both:

- The authentication API, `/auth/login`, `/auth/register` and the rest, is **one route handler**, `src/app/auth/[[...path]]/route.ts`, that answers every path under `/auth`.
- Your own API is more `route.ts` files, each built with a small helper, `withAuth`, that decides who may call it.
- The sign-in, sign-up and account **pages** are ordinary Next.js pages, using SelfAuth's browser module in `src/auth-client/`.

Everything is code in your project. There's no SelfAuth server to run, and nothing to call at run time.

::: tip Other ways to use Next.js with SelfAuth
- **The API only**, with your own frontend: `--frontend none`.
- **A different frontend**: `--frontend vue` or `--frontend react` puts the Next.js API in `server/` and a Vite app in `client/`.
- **Next.js as the frontend** of an Express, Fastify, Gin or Flask API: see [Use the pages with another backend](./with-another-backend).
:::

Don't know what a session or a permission is yet? [How it works](/start/how-it-works) explains the terms in five minutes.
