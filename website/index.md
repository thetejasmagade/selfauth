---
layout: home
title: SelfAuth documentation
description: SelfAuth writes sign-up, sign-in, sessions, roles and permissions into your own project as code you own. Step-by-step guides for Express, Fastify, Next.js, Gin and Flask, from the first command to production.
keywords: [authentication, authorization, express, fastify, next.js, gin, flask, vue, react, postgresql, generator]

hero:
  name: SelfAuth
  text: Authentication. Fully yours.
  image:
    src: /logo.svg
    alt: SelfAuth logo
  tagline: One command writes sign-in, sessions, roles and permissions into your project. You read every line, change what you need and deploy it where you like. There is no SelfAuth server to call.
  actions:
    - theme: brand
      text: What is SelfAuth?
      link: /start/what-is-selfauth
    - theme: alt
      text: Start the Express guide
      link: /express/
    - theme: alt
      text: Use an AI agent
      link: /ai/

features:
  - title: Code in your repository
    details: SelfAuth generates files and stops. The routes, the session handling and the tables live in your project and keep working without SelfAuth.
    link: /start/what-is-selfauth
    linkText: What you get
  - title: Five backends, four databases
    details: Express, Fastify, Next.js, Gin (Go) or Flask (Python), on PostgreSQL, MySQL, SQLite or MongoDB, with a Vue, React or Next.js frontend if you want one.
    link: /start/pick-your-stack
    linkText: Pick your stack
  - title: Tested against a written spec
    details: Every backend runs the same 90 conformance cases on every database, plus 29 more for the optional access tokens. CI fails when one breaks.
    link: /start/how-it-works
    linkText: How it works
  - title: Works with your AI agent
    details: Install the selfauth skill and ask Claude Code, Codex or Cursor to set it up. The agent runs the tested CLI and doesn't write auth code of its own.
    link: /ai/
    linkText: Use the AI skill
---

## Where to start

| You want to | Go to |
| --- | --- |
| **Learn** by building a small app, from the first command to production | The guide for your backend: [Express](/express/), [Fastify](/fastify/), [Next.js](/next/), [Gin](/gin/) or [Flask](/flask/) |
| **Choose** a backend, database and frontend | [Pick your stack](/start/pick-your-stack) |
| **Add** SelfAuth to an Express or Fastify project you already have | [`selfauth add`](/reference/cli/add) |
| **Hand the setup** to Claude Code, Codex or Cursor | [Use with an AI agent](/ai/) |
| **Send** real verification and password-reset email | [Send real email](/email/) |
| **Look up** a command, a setting, a route or an error code | [CLI](/reference/cli/), [configuration file](/reference/config-file), [HTTP API](/reference/http), [error codes](/reference/errors) |
| **Understand** what happens on each request | [How it works](/start/how-it-works) |
| **Fix** an error message | [Troubleshooting](/help/troubleshooting) |

::: warning Pre-alpha software
SelfAuth is at `0.x`, and a minor version can change the generated code. The [changelog](/resources/changelog) lists every change. Express, Fastify and Next.js claim the production profile on PostgreSQL, but the project assessed that itself: no independent security audit has happened yet. Have someone you trust review the code before real users depend on it, and follow your guide's "Get ready for production" chapter.
:::
