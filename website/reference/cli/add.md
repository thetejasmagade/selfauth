---
title: selfauth add and add-frontend
description: Add SelfAuth to an existing Express or Fastify TypeScript project, or its authentication module to an existing Vue or React app. Options, where files are written, the steps it prints, what it refuses and monorepos.
keywords: [selfauth add, add-frontend, existing project, --src, --allow-existing-auth, monorepo, tsconfig]
---

# `selfauth add` and `selfauth add-frontend`

These commands put SelfAuth into a project you already have. They only create new files. The edits to your own files are printed as steps for you to make.

Run [`selfauth detect`](./inspect#selfauth-detect) first. It tells you which command applies and what each one would need.

## `selfauth add`

Adds the backend to an existing Express or Fastify project written in TypeScript as ES modules.

```text
selfauth add [dir] [options]
```

| Option | Values | Default | Meaning |
| --- | --- | --- | --- |
| `--backend <framework>` | `express`, `fastify` | the one in `package.json` | Needed only when `package.json` lists both |
| `--database <db>` | `memory`, `postgresql`, `mysql`, `sqlite`, `mongodb` | `memory` | The store |
| `--src <dir>` | a relative path inside the project | the folder of the file that creates your app | Files go to `<dir>/selfauth/` |
| `--permissions <list>` | comma-separated | none | Your permissions, declared in the configuration |
| `--app-base-url <url>` | an `http://` or `https://` address | `http://localhost:5173` | The frontend address used in email links |
| `--tokens` | | off | Turns on [access tokens](/reference/access-tokens) in the generated configuration. Then create the key with [`selfauth keys generate`](./keys) |
| `--allow-existing-auth` | | off | Carry on although other authentication packages are installed, for a gradual migration |
| `-y`, `--yes` | | | Ask nothing, and accept the plan |
| `--dry-run` | | | Print the plan and write nothing |
| `--install` | | off | Install the dependencies with your package manager |

### Output

In an Express project whose app is created in `src/server.ts`, with the file list left out:

```text
SelfAuth add → /home/you/shop-api
Source folder: src (Express app created in src/server.ts)

Plan: create 25 new files; your existing files are not modified.
  ✓ Created 25 files under src/selfauth/.

Finish the integration (SelfAuth does not edit your files):

1. Install the dependencies:
     npm install express@^5.3.0 cookie@^2.0.2 @node-rs/argon2@^2.2.2
     npm install -D typescript@~6.0.3 @types/express@^5.0.6 @types/node@^22.20.8
2. Add to compilerOptions in tsconfig.json:
     "allowImportingTsExtensions": true,
     "rewriteRelativeImportExtensions": true,
3. Wire SelfAuth into your Express app (before your routes, error handler after them):
     import { setupSelfAuth } from "./selfauth/setup.ts";
     const selfauth = await setupSelfAuth(app);
     // your routes, e.g. app.get("/api/me", selfauth.auth.requireAuth, handler)
     app.use(selfauth.errorHandler);
4. Set SELFAUTH_APP_BASE_URL (your frontend's URL) in your environment; see src/selfauth/config/env.ts.
5. Browsers must send "X-SelfAuth-CSRF: 1" on POST/PUT/PATCH/DELETE requests (CSRF protection covers the whole app).

Then run `npx selfauth doctor`.
```

The versions in step 1 are the ones the generated code is tested with, so step 1 also moves an Express 4 project to Express 5. A `tsconfig.json` that already has both options skips step 2. Step 5 covers all your routes, `/auth` and yours alike.

With `--database postgresql`, `mysql` or `sqlite`, step 1 adds Prisma and the database driver, and a further step reads:

```text
4. Ignore the generated client: add "src/selfauth/generated/" to .gitignore, then:
     npx prisma generate && npx selfauth db plan && npx selfauth db migrate
     node --env-file=.env src/selfauth/scripts/seed.ts
```

### Where the files go

| Your app is created in | Files go to | Command |
| --- | --- | --- |
| a file in `src/` | `src/selfauth/` | `selfauth add` |
| a file in `server/` | `server/selfauth/` | `selfauth add` (or `--src server`) |
| a file in `backend/src/` | `backend/src/selfauth/` | `selfauth add` (or `--src backend/src`) |
| the project root | `selfauth/` | `selfauth add --src .` |

`add` finds the file that creates your app and writes beside it, and the second line of its output says what it picked. With several apps in one package it takes the first and lists the others. Pass `--src` to choose.

### What it refuses

`add` checks the project before it writes anything. Each of these stops it with exit code 1, ending with `Nothing was written.`

| Message | Fix |
| --- | --- |
| ``no package.json: use `selfauth init` for a new project.`` | `add` is for Node projects. For a new project, use [`init`](./init) |
| ``SelfAuth is already installed here (selfauth.manifest.json); use `selfauth upgrade`.`` | See [`upgrade`](./upgrade) |
| `package.json must have "type": "module" (the generated code is ESM).` | Switch the project to ES modules |
| `TypeScript is not a dependency.` and `no tsconfig.json found.` | Add TypeScript 5.7 or newer and a `tsconfig.json` |
| `tsconfig "include" (lib) does not cover src/selfauth/: add "src"` | Add the folder to `include` |
| `source folder '../x' must be a relative path inside the project` | Pass a folder inside the project to `--src` |
| `existing authentication packages: passport. … re-run with --allow-existing-auth if that is intended.` | Pass `--allow-existing-auth` if you mean to run both for a while |

### Limits

- `add` works on Express and Fastify projects. For Next.js, Gin and Flask, create a new project with `init`.
- It can't merge its models into an existing Prisma schema. Try it with `--database memory`, or copy the models by hand as a migration you review.

## `selfauth add-frontend`

Adds the authentication module to an existing Vue or React app: the API client, the session store, a router guard (Vue) or `<RequireAuth>` and `<GuestOnly>` (React), `<Can>`, and helpers for redirects and the tokens in email links. It doesn't create pages. You build your own sign-in, sign-up, verify-email and reset-password screens with the client.

```text
selfauth add-frontend [dir] [options]
```

| Option | Values | Default | Meaning |
| --- | --- | --- | --- |
| `--frontend <name>` | `vue`, `react` | the one in `package.json` | |
| `--src <dir>` | a folder | `src` | Files go to `<dir>/selfauth/` |
| `-y`, `--yes` | | | Ask nothing, and accept the plan |
| `--dry-run` | | | Print the plan and write nothing |
| `--install` | | off | Install missing packages with your package manager |

### Output

In a Vue app, with the file list left out:

```text
SelfAuth add-frontend → /home/you/web

Plan: create 8 new files under src/selfauth/; your existing files are not modified.
  ✓ Created 8 files under src/selfauth/.

Finish the integration (SelfAuth does not edit your files):

1. In your entry file (main.ts, next to the selfauth/ folder), create the client and store, guard the router, install the plugin:
     import { createAuthClient, createAuthPlugin, createAuthStore, installAuthGuard } from "./selfauth/index.ts";
     const client = createAuthClient({ onUnauthenticated: () => store.markSignedOut() });
     const store = createAuthStore(client);
     installAuthGuard(router, store, { login: "/login", forbidden: "/forbidden", home: "/" });
     createApp(App).use(createAuthPlugin(store)).use(router).mount("#app");
   Mark protected routes with meta: { requiresAuth: true } (and permission: "x.y" where needed).
2. Decide how the browser reaches the API. Same origin (a dev-server proxy for /auth and /api, one domain in production) is the default and the most secure. If the API is on another origin, pass baseUrl to createAuthClient and set the API's http.trustedOrigins; see docs/frontend-deployment.md.
3. Build your own login, sign-up, verify-email and reset-password pages with the client (client.login(...), client.register(...), verifyEmail(token) from the URL fragment). SelfAuth does not generate pages for an existing app.
4. Browsers send "X-SelfAuth-CSRF: 1" automatically through the client; use client.api(...) for your own calls.

Then run `npx selfauth validate` in this folder.
```

For React, step 2 wraps the app in `<AuthProvider store={store}>` instead. When `vue-router` or `react-router` is missing, the first step installs it, for example `npm install react-router`. Without TypeScript the command warns that nothing will type-check the module, and writes it all the same.

For step 2, [Frontend deployment](/reference/frontend-deployment) explains each way the browser can reach the API.

A project with neither Vue nor React is refused:

```text
  ✗ no Vue or React dependency found: only Vue and React frontends are supported (Angular, Svelte, Next.js and others are not).
```

For those, [Connect your own frontend](/express/use-your-own-frontend) shows how to call the API directly.

## Monorepos

At the root of a workspace (`pnpm-workspace.yaml` or the `workspaces` field), `detect` finds the packages and suggests a command for each:

```text
SelfAuth detect → /home/you/shop
  • package.json: yes, framework: none, TypeScript: no, ESM: no, package manager: unknown
  • database: none found
  • package apps/api: backend (express)
  • package apps/web: frontend (vue)

Recommendation: workspace — Monorepo root. Backend packages: apps/api. Frontend packages: apps/web. Run `selfauth detect <package>` on each, then `selfauth add <backend>` and `selfauth add-frontend <frontend>`.
  ✓ selfauth add apps/api
  ✓ selfauth add-frontend apps/web
```

Run the commands it suggests from the root, or from inside each package:

```bash
npx selfauth add apps/api --database postgresql --permissions orders.view
npx selfauth add-frontend apps/web
```

Each package gets its own `selfauth.manifest.json`.
