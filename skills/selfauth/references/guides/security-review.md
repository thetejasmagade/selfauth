<!-- Generated from docs/security-review.md by skills/scripts/sync-references.mjs. Do not edit; edit the guide. -->

# Security review

Phase 9 review of the Express reference implementation (the code `selfauth init`
and `selfauth add` generate) against specification 0.1. It records what was
checked, what it found, what was fixed, and what remains.

**This is a maintainer review, not an independent audit.** It was done by the
project with an AI coding assistant. An outside review is a condition of the
1.0 release (see [Before 1.0](#before-10)).

## Method

1. Every requirement without a conformance case has a verification entry
   (`conformance/verification.json` (in the SelfAuth repository)).
   Each one now has a **sign-off** in
   `conformance/adapters/express.json` (in the SelfAuth repository):
   the finding, and the test, source file or document that proves it. A test
   fails when a sign-off is missing or its evidence file does not exist.
2. The code-review items (13 requirements) were read against the code. The
   findings are in the sign-off table of [Conformance](conformance.md#sign-offs).
3. The generated code was searched for patterns that have no place in
   authentication code: `Math.random`, `eval`, `new Function`, `child_process`,
   `innerHTML`, and `console` calls in the auth modules. None are present.
   Tokens come from `crypto.randomBytes`, and secrets are compared with
   `timingSafeEqual`.
4. The quality gates below were added or confirmed.

## Findings and what was done

| # | Finding | Requirement | Resolution |
| --- | --- | --- | --- |
| 1 | The configuration schema allows MongoDB, which the Express adapter does not implement. A config naming it was accepted. | CONF-FILE-004 | `createAuth()` now refuses unsupported databases at startup. Test added. |
| 2 | No document said what is kept after account deletion or for how long. | IDENT-DELETE-005 | [Data retention](data-retention.md) added, checked against `deleteUser` and the schema. |
| 3 | The "no secrets in `.env.example`, `.env` is ignored" claim had no test. | SEC-SECRET-002 | A test now runs it over every generated variant. |
| 4 | Nothing enforced the "no password rotation" rule. | SEC-PWPOLICY-005 | A schema test asserts there is no age or rotation setting and rejects one. |
| 5 | Route guards were checked only by reading the examples. | AUTHZ-CORE-002 | A lint-style test fails on any example route without a guard. |
| 6 | No secret scanning in CI. | SEC-SECRET-001 | gitleaks runs over the full history. |
| 7 | The deployment guide did not say what HSTS looks like. | SEC-HTTP-002 | An example header and the production start-up check are documented. |
| 8 | Generated projects had no tests, so `validate-auth` reported `test` as skipped. | quality | Projects from `selfauth init` now ship a smoke test suite (`npm test`). |

None of the findings was an exploitable flaw in the authentication behaviour.
Findings 1 and 4 to 6 close gaps between what the specification promises and
what the build verified.

## Second review: automated hostile review (2026-11-18)

An AI agent that did not write the code was given the repository and told to
attack it (commit `0aee070`, local only, both backends, memory and PostgreSQL).
**It is still not an independent human audit**: one agent, one session, and it
says so in its own report. It found one real weakness that the first review and
the conformance suite had missed.

| # | Finding | Severity | Resolution |
| --- | --- | --- | --- |
| F1 | The per-account login limit was checked read-only before the password hash and counted only after it, so concurrent requests could all pass the check: 20 of 20 parallel guesses were evaluated against a limit of 5, on both backends and both stores (SEC-RATE-001). | Medium | The attempt is counted atomically before the hash and cleared by a verified password. The same flaw in the password-change check (not in the report, found while fixing F1) is fixed the same way. Conformance cases `CT-RATE-006` and `CT-PWCHG-004` fire ten guesses at once and require exactly the limit to be evaluated; both failed before the fix. |
| F6 | A malformed `:id` (for example `DELETE /auth/sessions/not-a-uuid`) returned 500 on the PostgreSQL store, 404 on the in-memory store. Any signed-in user could trigger it. No internals were exposed. | Low | The Prisma store treats an id that is not a UUID as not found. Conformance case `CT-SESS-006` covers it; it failed on PostgreSQL before the fix. |
| F5 | `--app-base-url` was written into `.env` unescaped, so a newline would add a line. Only the developer generating their own project could supply it. | Informational | `init` and `add` refuse spaces, control characters and non-http(s) addresses; the wizard asks again. |
| F3 | An oversized body with no `Content-Type` is `400` on Express and `413` on Fastify. Both reject it. | Informational | Left as is: no security effect. |
| F4 | `pnpm audit` lists advisories in dev and build tooling only (test utilities, ESLint, `picomatch` via `vue-router`). None ships in a generated app's runtime. | Informational | Tracked. The `picomatch` advisory is ignored on purpose in `pnpm-workspace.yaml` until a patch exists. |
| F2 | Release and CI workflows use floating action tags (`changesets/action@v1`, `gitleaks/gitleaks-action@v2`, and others). `release.yml` can publish to npm. | Low | **Open.** Pin third-party actions to full commit SHAs and keep them current with Dependabot. |

The review also attacked and found sound: account enumeration, CSRF, session
fixation and rotation, one-time token reuse under parallel requests, SQL and
header injection, mass assignment, the admin authorization surface, open
redirects, token handling in the frontends, and generator path traversal.

## Quality gates

| Gate | How |
| --- | --- |
| Unit tests | Vitest in every package (`pnpm test`). |
| Integration tests on a real database | The whole conformance suite and the store tests run on PostgreSQL 16 in CI. |
| End-to-end tests | One Playwright spec runs against the Vue and React apps. |
| Migration tests, fresh and pre-existing schemas | `apps/playground/test/postgres.test.ts` (DATA-MODEL-001, -003, -004). |
| Generated projects | `scripts/smoke-generated.sh` installs, type-checks, tests, builds, migrates and exercises each variant outside the repository. |
| Dependency scanning | `pnpm audit --prod --audit-level high` on every push; Dependabot weekly. |
| Static analysis | CodeQL (`security-extended`) on every push and pull request, and weekly. |
| Secret scanning | gitleaks over the full history, same schedule. |
| Support level | `report.test.ts` fails if a store measures below its published level ([Conformance](conformance.md)). |
| Security review | This document, plus an independent audit before 1.0. |
| Concurrency | Conformance cases fire parallel requests at one-time tokens and at the login and password-change limits. |

## Fastify production-profile review (2026-12)

Before Fastify claimed the production profile on PostgreSQL, its adapter was compared with the
Express one, which already claimed it. The core, the stores, the configuration and the
environment loading are the same files in both apps. The review covered what differs: the app
setup (`apps/playground-fastify/src/app.ts`), the binding (`src/auth/fastify`), the server, and
the `selfauth add` setup. The same 40 unusual requests went to both apps in production mode: bad
and encoded URLs, trailing slashes, CORS preflights, other HTTP methods, malformed and odd bodies,
wrong content types, duplicate headers, spoofed `X-Forwarded-For` and `X-Request-Id`. The answers
were then compared.

| # | Finding | Severity | Resolution |
| --- | --- | --- | --- |
| R1 | A URL Fastify could not decode (`/auth/%zz`) or an over-long path parameter got Fastify's own error body, with no request id and no `Cache-Control: no-store`, before any SelfAuth hook ran (ERR-FORMAT-001). | Low | `frameworkErrors` answers both with the error envelope: `400 VALIDATION_FAILED` and `404 NOT_FOUND`. Tests in `apps/playground-fastify/test/app.test.ts`. |
| R2 | Fastify sets `requestTimeout` to 0, which turns off Node's 300-second limit on receiving a request. A Fastify server was easier to tie up with slow uploads than an Express one. | Low | The app and `selfAuthServerOptions()` (for `selfauth add`) set it back to 300 seconds. |
| R3 | Requests Fastify itself refused (a wrong `Content-Length`, for example) were answered `500 INTERNAL_ERROR` and logged as server errors. | Informational | `400 VALIDATION_FAILED`, not logged as an error. The same flaw on Express (an unsupported charset, a body that won't decompress) is fixed the same way. |
| R4 | `selfauth add --tokens` (Express and Fastify) wrote a setup that never passed `SELFAUTH_TOKEN_SIGNING_KEY` to SelfAuth, so the app refused to start even with the key set. CI ran `add` without tokens only. | Medium (availability; fails closed) | Both setups pass the keys. CI now runs `add --tokens` on both backends; it failed with JWT-KEY-002 before the fix. |

Found equal on both: CSRF (header and origin checks, duplicate headers, cross-site and `null`
origins), CORS (allow-list only, no reflection), cookie flags, error bodies with no internals in
production, request ids never read from a header, forwarding headers ignored unless
`http.trustProxy` is set (a hop count means the same on both), body limits, and the shared
PostgreSQL rate-limit store. Remaining differences, none with a security effect: Fastify matches
`/auth/%6De` as `/auth/me` where Express answers 404; Fastify refuses a body without
`Content-Type: application/json` where Express ignores it; Express answers `OPTIONS` on a route
with its methods where Fastify answers 404.

## Next.js production-profile review (2026-12)

The same method as for Fastify. The core, the stores and the configuration are the same files as
in the Express app; the review covered the binding (`apps/playground-next/src/auth/next`), the
route files, `src/lib/auth.ts` and the start-up hook. The 40 requests went to a production build
(`next start`, PostgreSQL) and to Express, and the answers were compared.

| # | Finding | Severity | Resolution |
| --- | --- | --- | --- |
| N1 | Route handlers can't see the connection. With `http.trustProxy` set to `false`, every client has the same unknown address, so they all share one per-address rate-limit bucket: 100 login attempts in 15 minutes from anyone would lock everyone out of signing in (SEC-RATE-001). The binding only logged a warning, and `doctor` warned. | Medium (availability) | In production the server refuses to start with `trustProxy` `false` unless the platform supplies the address (`socketAddress`). The generated configuration already sets `1`. Test in `apps/playground-next/test/auth.test.ts`; it failed before the fix. |
| N2 | Next.js answers a URL it can't decode, and the `TRACE` method, with its own plain-text `500` before any SelfAuth code runs; `//auth/me` gets a `308` redirect. | Informational | Left as is: no internals are exposed, and no application code can intercept them. Listed in the adapter record's limitations. |

Found equal to Express: CSRF (header and origin checks, duplicate headers, cross-site and `null`
origins), CORS, cookie flags, body limits (streamed, so an oversized body is cut off without being
buffered), error bodies with no internals, request ids never read from a header, and Node's
request timeouts (Next.js keeps them). With `trustProxy` 1 and no proxy in front, the visitor
writes `X-Forwarded-For` and can get around the per-address limits (the per-account limits still
hold); the production chapter says to run Next.js behind a hosting platform or a reverse proxy.

## Token profile (2026-12)

The JWT access-token profile (TOKEN_PROFILE.md (`packages/spec/specs/TOKEN_PROFILE.md` in the SelfAuth repository),
ADR 0030 (`docs/adr/0030-jwt-access-token-profile.md` in the SelfAuth repository)) is off by default. What was checked when it
landed:

- [x] Only the configured asymmetric algorithm is accepted; `none`, `HS256` with the public key,
      a foreign key, a `kid` swap, `jwk`/`jku`/`crit` headers, a truncated signature and an
      oversized token are refused (`CT-JWT-*`, on every backend and store).
- [x] The server refuses to start with a signing key that is missing, unparsable, not a private
      key, for another algorithm or too weak (JWT-KEY-002). `selfauth doctor` reports the same,
      plus a previous key equal to the current one and an `http://` issuer in production.
- [x] Refresh tokens are random, stored only as hashes, single use; reusing one ends the session
      and records `auth.token.reuse_detected`. Parallel refreshes with one token: exactly one
      succeeds, on every store.
- [x] Token login refuses browser requests (an `Origin` header) unless the origin is listed in
      `authentication.tokens.allowedBrowserOrigins` (JWT-LOGIN-005), so a web app keeps the cookie.
- [x] Logs and audit events contain no token or key material (`inspectLogs`, `inspectEvents`).
- [x] Tokens from each core verify with the other cores and with a stock `jose` verifier that
      uses only the published keys.
- [x] The agent skill never creates or writes `SELFAUTH_TOKEN_SIGNING_KEY`; `selfauth keys
      generate` prints the key and writes nothing to disk.
- [ ] Residual: a service that checks tokens on its own accepts one until it expires, even after
      sign-out or a password change (JWT-EXT-002). Keep `accessTokenTtlSeconds` short.
- [ ] Residual: a client that loses a rotated refresh token to a network error must sign in again
      (no grace window).

## Residual risks and limits

- **Self-assessed.** Sign-offs record what the project checked. They are not
  a substitute for someone else attacking the code.
- **Timing.** The conformance suite does not assert timing (CONFORMANCE.md).
  The no-account-enumeration behaviour relies on always running a hash, which
  is tested, but a timing side channel was not measured.
- **Distributed rate limiting.** The PostgreSQL store serializes rate-limit
  updates across instances (tested with two). The in-memory store is per
  process and is not for production.
- **Mailer.** Email delivery is yours. Verification and reset links are only as
  safe as the provider and the template you write.
- **Existing Prisma projects.** `selfauth add` does not merge into an existing
  Prisma schema, so database changes there are manual.

## Before 1.0

- [ ] Independent security review of the reference implementation, with
      findings published here.
- [ ] Fuzz or property tests for the request parsers and the policy engine.
- [ ] A timing test for login and registration on a quiet machine.
- [ ] Re-run this review against the final specification.
