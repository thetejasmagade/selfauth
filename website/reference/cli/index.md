---
title: CLI overview
description: The selfauth command-line tool. How to run it, every command in one table, the shared options, exit codes, JSON output for scripts and coding agents, and how it behaves in a full-stack project.
keywords: [selfauth cli, npx selfauth, commands, selfauth --help, json output, exit codes]
---

# CLI overview

The `selfauth` CLI is a development tool. It writes files into your project, checks them, and helps you update them later. The code it generates never calls it, so your app keeps working without it.

## Running it

There's nothing to install:

```bash
npx selfauth <command>
```

Or add it to a project as a dev dependency, so the whole team runs the same version:

```bash
npm install -D @selfauth/cli
npx selfauth --version
```

```text
0.23.3
```

`selfauth` and `@selfauth/cli` are the same tool under two package names. It needs Node.js 22.18 or newer.

## All commands

| Command | What it does | Writes files? |
| --- | --- | :---: |
| [`init [dir]`](./init) | Create a new project (Express, Fastify, Next.js, Gin or Flask) | yes |
| [`add [dir]`](./add) | Add SelfAuth to an existing Express or Fastify project | yes (new files only) |
| [`add-frontend [dir]`](./add#selfauth-add-frontend) | Add the auth module to an existing Vue or React app | yes (new files only) |
| [`detect [dir]`](./inspect#selfauth-detect) | Inspect a project and recommend the right command | no |
| [`list`](./inspect#selfauth-list) | List the supported backends, databases and frontends | no |
| [`doctor [dir]`](./inspect#selfauth-doctor) | Check the configuration and production readiness | no |
| [`validate [dir]`](./inspect#selfauth-validate) | Check the configuration, the generated files and the database schema | no |
| [`diff [dir]`](./upgrade#selfauth-diff) | Show what this CLI's templates would change | no |
| [`upgrade [dir]`](./upgrade#selfauth-upgrade) | Update generated files you haven't edited | yes |
| [`db status\|plan\|migrate\|validate\|rollback\|generate`](./db) | Review and apply database migrations | the database, and `generate` writes a migration |
| [`keys generate`](./keys) | Print a new signing key for access tokens | no (prints it) |
| [`skill install [dir]`](./skill) | Install the agent skill for Claude Code, Codex or Cursor | yes |

Every command has `--help`:

```bash
npx selfauth --help
npx selfauth init --help
```

## Shared options and behavior

- `[dir]` is the project folder. Leave it out to use the current one.
- `--dry-run` (on `init`, `add`, `add-frontend`, `upgrade` and `skill install`) prints what would be written and writes nothing.
- `-y` or `--yes` (on `init`, `add`, `add-frontend` and `upgrade`) answers every question with its default, so the command runs in scripts and CI. Without a terminal the CLI asks nothing either.
- `--json` (on `detect`, `list`, `doctor` and `validate`) prints machine-readable output for scripts and coding agents. `doctor --json` has the keys `ok`, `errors`, `warnings` and `notes`.
- `init`, `add` and `add-frontend` only create files. They never overwrite one that exists.

Output lines start with a mark:

| Mark | Means |
| --- | --- |
| `✓` | Done, or the check passed |
| `✗` | An error. The command exits with code `1` |
| `⚠` | A warning. The exit code stays `0` |
| `•` | A note |

So `doctor` and `validate` fail a CI job when they report an error, and `db migrate` fails it when the review finds a change that needs approval.

## In a full-stack project

At the root of a project with `server/` and `client/`, `doctor`, `validate`, `diff` and `upgrade` cover both packages. `doctor` and `validate` start each line with `server:` or `client:`, and `diff` prints a section for each package. The `db` commands work from the root too: they run against `server/` and read `server/.env`.

## In CI

```yaml
- run: npx selfauth validate
- run: npx selfauth doctor
```

`validate` fails the build when the configuration is invalid, or when a Prisma schema and the ownership manifest disagree. `doctor` fails it on production-readiness errors, and lists the warnings.
