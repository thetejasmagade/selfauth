---
title: Flask (Python) guide
description: Build a small notes app with Flask, Python and SelfAuth from start to finish. Create the project, sign in, add endpoints, permissions, an admin view, a database table with SQL migrations, a frontend page, pytest tests and a production setup.
keywords: [flask, python, selfauth tutorial, notes app, flask authentication, flask permissions, python migrations]
---

# Flask (Python) guide

In this guide you build a small notes app on Flask, in Python. Maya signs up, saves notes and reads her own. Sam is an admin and can read everyone's. On the way you use every part of SelfAuth you'll need in a real project: sign-in, guards, permissions, your own table and its migrations, a frontend page, tests and a production setup.

Plan for an afternoon. Each chapter builds on the one before and ends with a way to check that it worked, so do them in order:

1. [Create your project](./create-project)
2. [Run it and sign in](./run-and-sign-in)
3. [Find your way around](./project-tour)
4. [Add endpoints](./endpoints)
5. [Add permissions](./permissions)
6. [Add a table](./add-a-table)
7. [Build the notes endpoints](./notes)
8. [Change a table later](./change-a-table)
9. [Add a frontend page](./frontend-page)
10. [Test your endpoints](./tests)
11. [Get ready for production](./production)

## Before you start

You need:

- [Python](https://www.python.org/downloads/) 3.11 or newer (`python3 --version` tells you).
- Node.js 22.18 or newer, only for the `selfauth` command (`node --version`).
- A terminal.

The guide uses SQLite, which comes with Python, so there's nothing else to install. Where PostgreSQL, MySQL or MongoDB need something different, a box or a tab shows it.

The `curl` commands are written for bash. On Windows, run them in Git Bash, which comes with [Git for Windows](https://git-scm.com/download/win). Where PowerShell needs a different command, the guide shows it.

New to sessions and permissions? [How it works](/start/how-it-works) explains the terms in a few minutes.

## Not following the whole guide?

These pages stand on their own. Each one says which chapters to do first.

- [Open the frontend and try it](./try-the-frontend): your project has Vue, React or Next.js pages, and you want to use them in the browser.
- [Connect your own frontend](./use-your-own-frontend): you have an API from `--frontend none` and a frontend of your own.
- [Use tokens from a mobile app or another service](./tokens): something other than a browser calls your API.
