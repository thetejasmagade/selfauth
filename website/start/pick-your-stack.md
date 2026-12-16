---
title: Pick your stack
description: Choose a backend, a database and a frontend for your SelfAuth project, check what to install first, and find the guide to follow.
keywords: [choose stack, express, fastify, next.js, gin, flask, python, postgresql, mysql, sqlite, mongodb, vue, react, prerequisites]
---

# Pick your stack

`selfauth init` asks for three things: a backend, a database and a frontend. Choose them before you start. Switching later means generating a new project and moving your own code into it.

## Backend

| Choose | When |
| --- | --- |
| **Express** | You write TypeScript or JavaScript. Pick it if you're unsure: it is the reference implementation. |
| **Fastify** | You write TypeScript and prefer Fastify. |
| **Next.js** | You build with Next.js and want the API in the same app as the pages. |
| **Gin** | You write Go. |
| **Flask** | You write Python. |

Express, Fastify and Next.js claim the production profile on PostgreSQL. Gin and Flask pass the same conformance cases but haven't been reviewed for that profile yet. [What is SelfAuth?](./what-is-selfauth#how-far-to-trust-it) explains the difference.

## Database

| Choose | When |
| --- | --- |
| **SQLite** | You're learning or trying things out. It's a single file and needs no database server. The guides use it. |
| **PostgreSQL** | You're building something real. It's the one database with a production claim. |
| **MySQL** | Your team or host already runs MySQL 8 or MariaDB. |
| **MongoDB** | You already run MongoDB 6 or newer. |
| **Memory** | You only want to look around. Everything is gone when the server stops, and you can't add your own tables. |

SQLite lives in one file on one machine, so it can't share rate limits between servers. Move to PostgreSQL, MySQL or MongoDB before you run more than one copy of your server.

## Frontend

| Choose | When |
| --- | --- |
| **None** | You only need an API, or you'll build the frontend yourself. Your guide's "Connect your own frontend" chapter shows how: [Express](/express/use-your-own-frontend), [Fastify](/fastify/use-your-own-frontend), [Next.js](/next/use-your-own-frontend), [Gin](/gin/use-your-own-frontend), [Flask](/flask/use-your-own-frontend). |
| **Vue** or **React** | You want ready-made sign-in, sign-up, password-reset and account pages. Your guide's "Open the frontend and try it" chapter shows them: [Express](/express/try-the-frontend), [Fastify](/fastify/try-the-frontend), [Gin](/gin/try-the-frontend), [Flask](/flask/try-the-frontend). |
| **Next.js** | You want those pages in a Next.js app. With the Next.js backend, the pages and the API are one app. With Express, Fastify, Gin or Flask, you get a Next.js app in front of that API: see [Next.js with another backend](/next/with-another-backend). |

With a frontend, the project has two folders: `server/` for the API and `client/` for the pages. The guides point out each path that changes. The one exception is the Next.js backend with the Next.js frontend, which stays a single app.

## Install these first

| For | You need |
| --- | --- |
| The `selfauth` command, Express, Fastify or Next.js | [Node.js](https://nodejs.org) 22.18 or newer. Check with `node --version`. |
| Gin | [Go](https://go.dev/dl/) 1.26 or newer, plus Node.js for the `selfauth` command |
| Flask | [Python](https://www.python.org/downloads/) 3.11 or newer, plus Node.js for the `selfauth` command |
| PostgreSQL, MySQL or MongoDB | A running database server with an empty database. SQLite and Memory need nothing. |

## Your guide

Each guide builds the same small app from start to finish: a notes app where people save notes and read their own, and admins can read everyone's.

- [Express guide](/express/)
- [Fastify guide](/fastify/)
- [Next.js guide](/next/) (pages and API in one app), or [Next.js with another backend](/next/with-another-backend)
- [Gin (Go) guide](/gin/)
- [Flask (Python) guide](/flask/)

Already have an Express or Fastify app in TypeScript? [`selfauth add`](/reference/cli/add) adds SelfAuth to it as new files and leaves your own code alone.
