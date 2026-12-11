# Plan: JWT access-token profile

Companion to [TOKEN_PROFILE.md](../../packages/spec/specs/TOKEN_PROFILE.md) (the specification) and
[ADR 0030](../../docs/adr/0030-jwt-access-token-profile.md).
Seven pull requests, each green on its own, in the order below. Nothing reaches users until PR 6
ships the CLI option, and the profile stays off by default after that.

## What gets built

- `POST /auth/token`, `/auth/token/refresh`, `/auth/token/revoke` and
  `GET /auth/.well-known/jwks.json` on every backend: Express, Fastify and Next.js (one shared
  TypeScript core), Gin (Go) and Flask (Python).
- `Authorization: Bearer` accepted wherever a session is required, including the project's own
  routes guarded by `requireAuth` / `requirePermission` (and their Go and Python equivalents).
- A `kind` column on sessions and a new `auth_refresh_tokens` table, on every database.
- `selfauth init --tokens`, a wizard question, `selfauth keys generate`, and `doctor` / `validate`
  checks for the signing key.
- Docs: a "Use tokens from a mobile app or another service" chapter in each backend guide,
  verification examples for other services, reference pages, FAQ, skill.

## Decisions to confirm before PR 1

These are the choices the spec makes. Each is easy to change now and expensive later.

| # | Question | Proposed answer | Why |
| --- | --- | --- | --- |
| 1 | Default algorithm | `ES256` (also `EdDSA`, `RS256`) | Supported by every gateway and library people will verify with. EdDSA support is still patchy (some API gateways lack it). |
| 2 | Signature-only verification in the issuing app? | No: always load the session (`sid`) | Keeps AUTHN-SESS-006. The cost is the one lookup per request that cookies already pay. |
| 3 | Access token lifetime | 5 minutes default, 15 maximum | Bounds how long a revoked token works at other services. |
| 4 | Refresh-token rotation grace period | None: strictly single-use | Simplest correct rule. Mobile clients must save the new token before using it; the docs show how. A grace window can be added later without breaking clients. |
| 5 | Roles in the token | Off by default, opt-in | Claims go stale and leak; the issuer never uses them anyway. |
| 6 | Browser use of the token endpoint | Refused unless the origin is allowed | Keeps refresh tokens out of `localStorage` by default (ADR 0008's main worry). |
| 7 | Libraries | `node:crypto` (TS), the Go standard library (Go), `cryptography` (Python) | Node imports JWKs and signs ES256, EdDSA and RS256 natively, and the verification order is SelfAuth's own code in any case, so the TypeScript core adds no dependency (changed in PR 2; it was `jose`). The Go core does the same with `crypto/*` (changed in PR 4; it was `go-jose/v4`). Python uses `cryptography` for the signatures and its own verifier (changed in PR 5; it was `PyJWT[crypto]`). The forged-token cases and a mutation test cover the verifier. |
| 8 | Key format | A private JWK in one environment variable | One line fits `.env` and every platform's secret store; PEM needs multi-line handling. |

## PR 0 — this proposal

- `docs/adr/0030-jwt-access-token-profile.md` (status **Proposed**), `proposals/jwt-access-tokens/`.
- Done: the recommended decisions were accepted and the ADR is Accepted.
- Done when: the decisions above are confirmed or changed, and the ADR is marked Accepted.

## PR 1 — specification and conformance harness (no adapter changes)

Spec:
- Move `SPEC.md` to `packages/spec/specs/TOKEN_PROFILE.md`, add it to `SPEC_FILES`
  (`packages/spec/src/files.ts`). `specVersion` stays `0.1`: the specification is still a draft,
  the profile is optional and additive, and a bump would change every adapter record and every
  generated configuration for nothing they use.
- Amend the existing documents:
  - AUTHENTICATION_SPEC: the session terms cover both kinds; AUTHN-SESS-001 ("delivered only in a
    cookie") applies to cookie sessions, with token sessions pointing to JWT-REFRESH-*.
  - DATA_MODEL: `Session.kind`, `token_reuse`, `RefreshToken`.
  - SECURITY_REQUIREMENTS: `auth.token.reuse_detected` in SEC-AUDIT-001; the threat-model rows.
  - CONFIGURATION_SPEC: the `authentication.tokens.*` keys, `rateLimit.tokenRefresh`, the two
    environment variables.
  - OPTIONAL_CAPABILITIES: the "API access tokens" section points to TOKEN_PROFILE and keeps
    personal access tokens as a separate, later capability.
- `selfAuthConfigSchema` (`packages/spec/src/config.ts`): the new keys and their bounds, including
  "issuer and audience required when enabled". Schema tests for each bound. The `tokens` block
  and `rateLimit.tokenRefresh` are optional, so configurations without them resolve exactly as
  before and the Go and Python parsers need no change until they implement the profile.

Conformance:
- `conformance/cases/tokens.json`: 29 cases (`CT-JWT-001`…`029`), all `"requires": ["tokens"]`.
- `conformance/src/schema.ts`: `requires` on cases and verification entries; the new operations
  `tokenLogin`, `refresh`, `revokeToken`, `getJwks`, `forgeToken`, `rotateSigningKey`; a
  step-level `bearer` field. Their views are documented in CONFORMANCE.md.
- `conformance/src/compliance.ts`, `render.ts`: `runSuite`, `evaluateLevels`, `checkSignoffs` and
  the generated documents leave out cases and items for capabilities the adapter doesn't claim.
- `conformance/src/runner/`: `runCase` refuses a case with `requires` for now. The HTTP mapping of
  the new operations, the `jwt` view, `forgeToken` and the driver's key ring (`tokenKeys()`,
  `rotateSigningKey()`) move to PR 2, where the first adapter can run them.
- `conformance/adapters/*.json`: a `capabilities` list (empty for now); `docs/conformance*.md`
  regenerated with a "Token profile (optional)" coverage row and a "not claimed" line.
- `conformance/verification.json`: the non-case entries (JWT-SCOPE-003, JWT-VERIFY-005,
  JWT-EXT-001/002, JWT-KEY-001/002).

Done when: CI is green, the coverage rule counts every new MUST as covered, and no adapter claims
the capability yet.

## PR 2 — TypeScript core and Express (done)

What landed differs from the outline below in four places:
- `tokens.ts` uses `node:crypto` instead of `jose` (decision 7).
- `Session.kind` is a nullable column with the default `cookie` (NULL counts as cookie). A
  `NOT NULL` column makes Prisma rebuild the whole table on SQLite, which `selfauth db plan` flags
  as destructive; a nullable one is a plain `ADD COLUMN` everywhere.
- The migration ships to every backend now, Gin and Flask included (their `db/migrations` and
  manifests), so PRs 4 and 5 only add code.
- `scripts/sync-dialects.mjs` derives one MySQL and SQLite migration per PostgreSQL migration, from
  the schema each migration left behind (`scripts/dialect-history/<migration>.prisma`).

Core (`apps/playground/src/auth/core/`), shared later by Fastify and Next.js:
- `tokens.ts`: key loading and validation (JWT-KEY-002), thumbprint `kid`, JWKS, `issueAccessToken`,
  `verifyAccessToken` (strict order, JWT-VERIFY-001/002), using `jose`.
- `service.ts`: `tokenLogin`, `refresh`, `revoke`; token-aware `changePassword`, `logout`,
  `listSessions`; `authenticateBearer` that loads the session (JWT-VERIFY-003). Login rate-limit
  counters shared with cookie login.
- `store.ts`: `createSession({kind})`, `createRefreshToken`, `consumeRefreshToken` (atomic
  "mark used where unused, return session"), `findRefreshToken`, cookie lookup restricted to
  `kind = cookie`.

Stores:
- Memory store; Prisma store (`stores/prisma.ts`) with a conditional `updateMany` for the atomic
  consume; Mongoose store (`.dialect/mongodb/.../mongoose.ts`) with `findOneAndUpdate` on
  `usedAt: null`.
- Migration `prisma/migrations/<timestamp>_selfauth_tokens/` (PostgreSQL), plus the derived MySQL and
  SQLite versions (`scripts/sync-dialects.mjs`). The migration adds a column with a default and a
  new table, so `selfauth db plan` reports it as safe.

Express binding (`src/auth/express/index.ts`):
- The four routes; bearer authentication ahead of cookie authentication with no fallback
  (JWT-AT-008); CSRF skipped only for bearer-authenticated requests; `Authorization` added to CORS
  allowed headers only for `allowedBrowserOrigins`; `no-store` and `WWW-Authenticate`.
- `requireAuth` / `requirePermission` accept bearer tokens.

Tests: the token conformance cases on memory, PostgreSQL, SQLite, MySQL and MongoDB; unit tests for
key validation (missing, malformed, public-only, wrong curve, RSA 1024, algorithm mismatch); a
property test that random edits to a valid token never verify.

Done when: Express claims `tokens` in `conformance/adapters/express.json` on every store.

## PR 3 — Fastify and Next.js (done)

Landed as outlined. Two details: the Next.js auth routes normally force `Cache-Control: no-store`,
so the pipeline now leaves a header a route set itself (the JWKS's `public, max-age=300`); and each
app has a small `tokens.test.ts` for its own `createAuth`, while key validation stays tested once in
the shared core (kept identical by `shared-files.test.ts`).

Both reuse the core from PR 2; the work is the binding.
- `apps/playground-fastify`: routes, the bearer hook, CORS and CSRF changes, the same migration.
- `apps/playground-next`: route handlers under `app/auth/[[...path]]`, `withAuth` accepting bearer
  tokens, the same migration.
- The Next.js frontend (`apps/playground-next-web`) does not change: its proxy forwards
  `Authorization` untouched, and a test proves the frontend never calls `/auth/token`.

Done when: both adapters claim `tokens` on every store.

## PR 4 — Go (Gin) (done)

Landed as outlined, with one change: like the TypeScript core in PR 2, `tokens.go` uses only the
standard library (`crypto/ecdsa`, `crypto/ed25519`, `crypto/rsa`) instead of go-jose. The verifier
is SelfAuth's own code in either case, and the forged-token cases, a random-edit test and the
cross-language test (`apps/playground-gin/test/conformance/cross-language.test.ts`: each side
verifies the other's tokens for ES256, EdDSA and RS256, and both publish the same JWKS) cover it.
The migration already existed from PR 2. The Gin conformance harness gained `token-keys` and
`rotate-key` control endpoints and the `refreshToken` storage view; the record claims `tokens` and
passes all 119 cases on memory, PostgreSQL, MySQL, SQLite and MongoDB.

- `internal/auth/tokens.go`: the same key rules, verification
  order and JWKS as the TypeScript core.
- `internal/auth/service.go`: the same operations.
- Stores: memory, `sqlstore` (PostgreSQL, MySQL, SQLite: `UPDATE … WHERE used_at IS NULL` and check
  rows affected), `mongostore`.
- `db/migrations/<timestamp>_selfauth_tokens/` (the same SQL as PR 2, kept in sync by the existing
  migration contract test).
- `internal/ginauth`: routes, bearer middleware, CORS and CSRF changes.

Done when: Gin claims `tokens` on every store, and a cross-language test verifies a Go-issued token
with the TypeScript verifier and the other way round.

## PR 5 — Python (Flask) (done)

Landed as outlined, with one change: like the other two cores, `tokens.py` writes the JWT rules out
itself and takes only the signatures from a library, `cryptography` (ECDSA, Ed25519, RSA), instead
of PyJWT. The checks then run in exactly the TypeScript and Go order, and the algorithm always comes
from the key. `cryptography>=42` is a new dependency of generated Flask projects; it was already
installed with `PyMySQL[rsa]`. The forged-token cases, a random-edit test and the cross-language
test (`apps/playground-flask/test/conformance/cross-language.test.ts`) cover the verifier. The
migration already existed from PR 2. The Flask conformance harness gained `token-keys` and
`rotate-key` and the `refreshToken` storage view; the record claims `tokens` and passes all 119
cases on memory, PostgreSQL, MySQL, SQLite and MongoDB.

- `app/auth/tokens.py`: the same key rules, verification order and JWKS as the TypeScript core.
- `app/auth/service.py`, `app/store/{memory,sqlstore,mongostore}.py`, `db/migrations/`,
  `app/flask_auth.py`.
- Cross-language verification test as in PR 4.

Done when: Flask claims `tokens` on every store.

## PR 6 — CLI and generated projects (done, #91)

Landed as outlined, with these changes. No dependency is added: the three cores already sign with
`node:crypto`, the Go standard library and `cryptography` (decision 7), and the token code and its
migration are in every generated project, off until `authentication.tokens.enabled` is set. So
`--tokens` writes only the configuration (issuer `http://localhost:3000`, the development address of
every generated API; audience the project name) and a commented placeholder in `.env.example`: a set
but empty variable would stop `>> .env` from working with the Flask loader, which keeps the first
definition. `selfauth upgrade` brings the token code and migration into an older project like any
other template change. The key checks (missing, wrong algorithm, too weak, previous equal to
current, `http://` issuer with `NODE_ENV` or `APP_ENV` `production`) are in `doctor`, which reads
`.env` and the environment; `validate` keeps checking the schema, which already requires `issuer`
and `audience` when the profile is on. `keys generate` prints a 3072-bit key for RS256, and every
line it prints is valid in `.env`. The generated TypeScript tests create a throwaway key and run a
token round trip when the profile is on (skipped when off); the Go and Flask projects already ship
their token tests. `scripts/smoke-tokens.sh` holds the round trip the four smoke scripts run with
`SMOKE_TOKENS=1`, after checking that `doctor` flags the missing key.

- `selfauth init --tokens` and a wizard question ("Will mobile apps or other services call this
  API?", default no). With it: `authentication.tokens` in `selfauth.config.json`, the two variables
  in `.env.example` (placeholders only, SEC-SECRET-002), the JOSE dependency, the token routes.
- `selfauth keys generate [--algorithm ES256|EdDSA|RS256]`: prints a private JWK line for `.env`
  and the matching public JWK, using the platform CSPRNG. Nothing is written to disk.
- `selfauth doctor` / `validate`: profile on with no key, a key that doesn't match the algorithm,
  `http://` issuer in production, a previous key equal to the current one.
- Existing projects: `selfauth upgrade` brings in the token migration and code when the project
  turns the profile on; `selfauth add` supports `--tokens`.
- `pnpm templates:sync`; generated-project tests include a token round trip; the smoke scripts
  (`scripts/smoke-*.sh`) run token login, a bearer request, refresh, reuse detection and revoke
  for each backend; the CI matrix gains one `tokens` row per backend.

Done when: a generated project on each backend passes its own tests with the profile on and off.

## PR 7 — documentation, skill, release (done)

Landed as outlined. The verification examples were run against a generated server; the skill
already carried the references, so it gained rule 10 (cookies for browsers, tokens only for other
clients). Release is the usual changesets PR.


- Website: a chapter in each backend guide ("Use tokens from a mobile app or another service"):
  turning it on, generating a key, the login, bearer and refresh flow with `curl`, storing refresh
  tokens on iOS and Android (Keychain, Keystore), rotating keys.
- A "Verify SelfAuth tokens in another service" page with TypeScript, Go and Python examples
  (JWT-EXT-001), and the revocation-delay explanation (JWT-EXT-002).
- Reference: configuration, environment variables, the four routes, CLI `keys generate`, errors.
- FAQ: rewrite "Can I use JWTs instead of session cookies?" (browser: no; other clients: yes, with
  the profile).
- `skills/selfauth`: references synced, and a decision rule for agents: cookies for the generated
  frontends, tokens only for native clients and other services.
- `docs/security-review.md`: new checklist items for the token profile; ADR 0030 → Accepted;
  ROADMAP; a changeset (minor bump).

## Testing strategy

| Layer | What |
| --- | --- |
| Conformance | ~35 `CT-JWT-*` cases, run on 5 backends × 5 stores |
| Negative crypto | Forged tokens: `none`, `HS256` with the public key, foreign key, `kid` swap, `jwk`/`jku` headers, `crit`, truncated signature, 9 KiB token |
| Concurrency | Parallel refresh with one token: exactly one success, on every store |
| Cross-language | Tokens issued by each core verify with the other two cores' verifiers, and with a stock `jose` verifier using only the JWKS |
| Key handling | Startup refusals (JWT-KEY-002) per language; rotation with previous key |
| Leak checks | `inspectLogs` / `inspectEvents` contain no token or key material |
| Generated projects | Token round trip in each backend's generated tests and smoke script |

## Risks

| Risk | Mitigation |
| --- | --- |
| A library default undoes a rule (e.g. accepts `alg` from the header) | Pin algorithms explicitly; the forged-token cases run on every adapter |
| Atomic refresh is hard on a store | Conditional update with a rows-affected check; the concurrency case runs on every store, including MongoDB |
| People use the profile for their SPA and keep tokens in `localStorage` | Browser origins refused by default; docs and skill say cookies for browsers |
| People expect OAuth or OpenID Connect | ADR, spec and docs say plainly that it isn't, and point to alternatives |
| Mobile clients lose a rotated refresh token on a network error | Docs show save-then-use; a grace window stays a possible later change (decision 4) |
| Clock drift between servers | Configurable skew, 30 s default, 120 s maximum |
| Extra dependency per generated project | Added only when the profile is on; Dependabot and the audit job cover it |

## Size

Roughly: PR 1 medium, PR 2 large (the core and five stores), PR 3 small, PR 4 large, PR 5 large,
PR 6 medium, PR 7 medium. PRs 4 and 5 can run in parallel once PR 2 is merged, because PR 2 fixes
the behaviour that the conformance cases pin down.
