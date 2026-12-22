---
title: The configuration file
description: Every option of selfauth.config.ts and selfauth.config.json with its default and allowed range, for Express, Fastify, Next.js, Gin and Flask. Sessions, passwords, rate limits, access tokens, authorization and HTTP.
keywords: [selfauth.config.ts, configuration, options, defaults, session timeout, password policy, argon2, rate limit, csrf, trustProxy]
---

# The configuration file

Everything about how the authentication code behaves is configuration, so you rarely need to edit the code itself. Secrets never go in this file. They come from [environment variables](./environment).

| Backend | File | Format |
| --- | --- | --- |
| Express, Fastify, Next.js | `src/config/selfauth.config.ts` (`server/src/config/…` when the project has `server/` and `client/`) | A TypeScript object named `config`, with quoted keys |
| Gin, Flask | `selfauth.config.json` in the project root (`server/` with a frontend) | JSON. The server reads it from the folder it starts in, or from the path in `SELFAUTH_CONFIG` |

## How it's checked

`selfauth validate` checks the configuration, and the rules are strict. Gin and Flask make the same checks when the server starts. Express, Fastify and Next.js check only a few production settings when they start: there, `npm run typecheck` catches unknown and missing keys, and `selfauth validate` the ranges and the cross-field rules:

- Unknown keys are rejected, so a typo in a security setting can't be silently ignored.
- Values outside the allowed range are rejected, not quietly adjusted. A weak setting fails fast instead of shipping.
- Cross-field rules apply too. A `__Host-` cookie name, for example, needs `secure: true`.

- Keep every key the generated file has, and change only the values. The Flask server refuses a file with a key left out (`authentication.rateLimit.passwordChange is required`), the Gin server reads a missing value as zero or `false` (a missing `password.rejectCommon` turns the common-password check off), and the TypeScript type requires every key. `selfauth validate` reports each missing key: `config authentication.password.rejectCommon: missing; keep every key of the configuration (the default is true)`. The keys inside `authentication.tokens` are the exception: every backend fills in their defaults.

You can check the file at any time without starting the server:

```bash
npx selfauth validate
```

```text
  ✓ selfauth configuration is valid
```

A bad value fails with a message that names the key:

```text
  ✗ config authentication.password.minLength: Too small: expected number to be >=8
  ✗ config authentication.sessions.cookie: Unrecognized key: "bogus"
```

Restart the server after every change. The file is only read at startup.

## The generated defaults

```ts
export const config: SelfAuthConfig = {
  specVersion: "0.1",
  adapter: { backend: "express", frontend: "none", database: "postgresql", orm: "prisma" },
  authentication: {
    methods: ["password"],
    emailVerification: { mode: "required", tokenTtlMinutes: 1440 },
    registration: { revealExistingEmail: false, signInAfterRegistration: false },
    passwordReset: { tokenTtlMinutes: 30 },
    password: {
      minLength: 8,
      maxLength: 128,
      rejectCommon: true,
      hashing: { memoryKiB: 19456, iterations: 2, parallelism: 1 },
    },
    sessions: {
      strategy: "database",
      idleTimeoutMinutes: 10080,
      absoluteTimeoutMinutes: 43200,
      touchIntervalSeconds: 60,
      cookie: { name: "__Host-session", sameSite: "lax", secure: true },
    },
    rateLimit: { /* see Rate limits */ },
  },
  authorization: {
    strategy: "rbac",
    permissions: [],
    roles: { user: [], admin: [] },
    defaultRoles: ["user"],
    reauthenticationWindowMinutes: 15,
  },
  http: {
    bodyLimitBytes: 16384,
    basePath: "/auth",
    trustedOrigins: [],
    trustProxy: false,
    csrf: { mode: "header", headerName: "X-SelfAuth-CSRF" },
  },
};
```

The generated file quotes every key, so the same content works as JSON. `adapter` depends on what you chose with `init`, and the Next.js backend sets `http.trustProxy` to `1`.

## `adapter`

This describes the project and `init` sets it. Don't change it by hand, because it has to match the code that was generated.

| Key | Values | Notes |
| --- | --- | --- |
| `adapter.backend` | `express`, `fastify`, `next`, `gin`, `flask` | Required |
| `adapter.frontend` | `vue`, `react`, `next`, `none` | Default `none` |
| `adapter.database` | `postgresql`, `mysql`, `sqlite`, `mongodb`, `memory` | Required. `memory` is for development only |
| `adapter.orm` | `prisma`, `mongoose`, `none` | Required. For Express, Fastify and Next.js, PostgreSQL, MySQL and SQLite pair with `prisma`, MongoDB with `mongoose` and memory with `none`. Gin and Flask always use `none` |

## Authentication

### `authentication.methods`

`["password"]`. Email and password is the only sign-in method so far.

### Email verification

| Key | Default | Range | Meaning |
| --- | --- | --- | --- |
| `emailVerification.mode` | `"required"` | `required`, `optional`, `off` | `required`: accounts start `pending` until the link is used. `optional` or `off`: accounts are active immediately (`selfauth doctor` warns) |
| `emailVerification.tokenTtlMinutes` | `1440` (24 h) | 5 – 10080 | How long a verification link works |

### Registration

| Key | Default | Meaning |
| --- | --- | --- |
| `registration.revealExistingEmail` | `false` | `true` answers `409 EMAIL_TAKEN` for a known email. Friendlier, but it lets anyone find out who has an account |
| `registration.signInAfterRegistration` | `false` | `true` signs the user in right after registering. Requires `revealExistingEmail: true` and verification mode `optional` or `off` |

### Password reset

| Key | Default | Range |
| --- | --- | --- |
| `passwordReset.tokenTtlMinutes` | `30` | 5 – 60 |

### Password

| Key | Default | Range | Meaning |
| --- | --- | --- | --- |
| `password.minLength` | `8` | 8 – `maxLength` | Shortest accepted password (Unicode characters) |
| `password.maxLength` | `128` | 64 – 1024 | Longest accepted password |
| `password.rejectCommon` | `true` | | Refuse passwords from a list of the most common ones |
| `password.hashing.memoryKiB` | `19456` (19 MiB) | at least 19456 when `iterations` ≥ 2; at least 47104 when `iterations` = 1 | Argon2id memory cost |
| `password.hashing.iterations` | `2` | 1 – 10 | Argon2id time cost |
| `password.hashing.parallelism` | `1` | 1 – 16 | Argon2id lanes |

The hashing cost can't go below the OWASP minimums: `validate` reports `Argon2id parameters are below the minimum`. Raising it makes each sign-in slower and uses more memory per attempt, so test under load.

For a longer minimum, change one value in the `password` block:

```json
"minLength": 12,
```

The server is what enforces the length, but the frontend forms carry a browser hint. After raising `minLength`, update the `minlength` attribute on the register, reset password and account pages. See [Add a frontend page](/express/frontend-page).

### Sessions

| Key | Default | Range | Meaning |
| --- | --- | --- | --- |
| `sessions.strategy` | `"database"` | `database` | Sessions are rows in your database |
| `sessions.idleTimeoutMinutes` | `10080` (7 days) | 5 – `absoluteTimeoutMinutes` | A session ends after this long without use |
| `sessions.absoluteTimeoutMinutes` | `43200` (30 days) | 5 – 525600 | A session ends this long after sign-in, however busy |
| `sessions.touchIntervalSeconds` | `60` | 0 – 3600 | Minimum time between database writes that extend the idle timeout |
| `sessions.cookie.name` | `"__Host-session"` | | A `__Host-` name requires `secure: true` |
| `sessions.cookie.sameSite` | `"lax"` | `lax`, `strict`, `none` | `none` requires `csrf.mode: "token"` and `secure: true` |
| `sessions.cookie.secure` | `true` | | `false` only for localhost. Refused in production |

To sign people out after one day without use, and seven days after they signed in:

```json
"idleTimeoutMinutes": 1440,
"absoluteTimeoutMinutes": 10080,
```

Outside production, every backend renames the cookie to `dev_session` and drops `Secure`, because browsers refuse `Secure` cookies on plain `http`. In the TypeScript backends that's `localDevelopmentConfig` in `src/config/dev-config.ts`; in Gin and Flask, `LocalDevelopment()` and `local_development()`.

### Rate limits

<a id="rate-limits"></a>

Each operation is limited per account and per address, within a window measured in seconds. The defaults use a 900 second (15 minute) window:

| Operation (`rateLimit.<op>`) | `perAccount` limit | `perAddress` limit |
| --- | --- | --- |
| `login` | 5 | 100 |
| `passwordChange` | 5 | 100 |
| `register` | 3 | 20 |
| `passwordResetRequest` | 3 | 20 |
| `verificationResend` | 3 | 20 |

Both `perAccount` and `perAddress` are objects shaped `{ limit, windowSeconds }`, where `limit` is at least 1 and `windowSeconds` is between 1 and 86400. A stricter login limit looks like this:

```ts
rateLimit: {
  login: {
    perAccount: { limit: 3, windowSeconds: 900 },
    perAddress: { limit: 50, windowSeconds: 900 },
  },
  // …and the other four operations, unchanged
}
```

When a limit is hit you get `429 RATE_LIMITED` with a `Retry-After` header. The attempt is counted before the password is checked, so guesses can't outrun the limit.

::: warning Behind a proxy

Per-address limits use the client's address. Behind a reverse proxy or load balancer, set `http.trustProxy`, or every user appears to come from the proxy and they all share one limit. In a Next.js backend this setting matters more: route handlers can't see the connection at all, so the address is always read from `X-Forwarded-For`, and the generated configuration sets `trustProxy: 1`. With `false` the address is unknown and every visitor shares one limit. See [the production chapter](/next/production#_4-tell-selfauth-how-many-proxies-are-in-front-of-you).

:::

### Access tokens

The optional token profile: short-lived JWT access tokens and rotating refresh tokens for mobile apps, desktop apps and command-line tools. See [Access tokens (JWT)](./access-tokens) for how to use it. Every backend implements it. Leaving the block out is the same as `enabled: false`.

| Key | Default | Range | Meaning |
| --- | --- | --- | --- |
| `tokens.enabled` | `false` | | Turns on the token routes |
| `tokens.algorithm` | `"ES256"` | `ES256`, `EdDSA`, `RS256` | How access tokens are signed. The key comes from `SELFAUTH_TOKEN_SIGNING_KEY` |
| `tokens.issuer` | none | an absolute URL | The `iss` claim. Required when enabled |
| `tokens.audience` | none | | The `aud` claim. Required when enabled |
| `tokens.accessTokenTtlSeconds` | `300` | 60 – 900 | How long an access token lasts |
| `tokens.clockSkewSeconds` | `30` | 0 – 120 | Leeway for clocks that disagree |
| `tokens.claims.email` | `false` | | Put the email address in access tokens |
| `tokens.claims.roles` | `false` | | Put a snapshot of roles and permissions in access tokens |
| `tokens.allowedBrowserOrigins` | `[]` | origins | Browser origins allowed to sign in for tokens. Browsers are refused by default |

Refreshing has its own per-address limit, `rateLimit.tokenRefresh`, of 60 requests per 60 seconds by default.

## Authorization

| Key | Default | Meaning |
| --- | --- | --- |
| `authorization.strategy` | `"rbac"` | Role-based access control |
| `authorization.permissions` | `[]` | Your permissions: two or more lowercase parts joined by dots, such as `notes.view`, unique, and not starting with `auth.` |
| `authorization.roles` | `{ user: [], admin: [] }` | Role name → list of permissions. Permissions must be declared above (or be `auth.*` system permissions) |
| `authorization.defaultRoles` | `["user"]` | Roles new accounts receive. Must exist and must not include `admin` |
| `authorization.reauthenticationWindowMinutes` | `15` (1 – 1440) | How recently an admin must have entered their password to use the admin routes. Older, and they get `REAUTHENTICATION_REQUIRED` |

See [Permissions and roles](/express/permissions), and re-run the seed after changing roles.

## HTTP

| Key | Default | Range | Meaning |
| --- | --- | --- | --- |
| `http.basePath` | `"/auth"` | starts with `/` | Where the authentication routes are served. The frontend client must use the same value |
| `http.bodyLimitBytes` | `16384` (16 KiB) | 1024 – 1048576 | Larger bodies get `413 PAYLOAD_TOO_LARGE` |
| `http.trustedOrigins` | `[]` | origins such as `https://app.example.com`, with no path or trailing slash | Origins allowed by the CSRF origin check and by CORS (with cookies). The origin of `SELFAUTH_APP_BASE_URL` is always trusted |
| `http.trustProxy` | `false` (`1` for Next.js) | `false`, a number of proxies from 1 to 32, or a list of proxy addresses | Whether to believe `X-Forwarded-For`, and how far |
| `http.csrf.mode` | `"header"` | `header`, `token` | `header`: a fixed header. `token`: a signed token bound to the session, required for cross-site setups |
| `http.csrf.headerName` | `"X-SelfAuth-CSRF"` | | Name of the CSRF header |

Behind one reverse proxy or a hosting platform's load balancer:

```json
"trustProxy": 1,
```

With the frontend on a sibling subdomain, such as `app.example.com` calling `api.example.com`:

```json
"trustedOrigins": ["https://app.example.com"],
```

[Frontend deployment](./frontend-deployment) explains which setup needs which settings.
