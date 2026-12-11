# ADR 0030 — JWT access-token profile for non-browser clients

- **Status:** Accepted
- **Date:** 2026-12-09
- **Specification:** [`TOKEN_PROFILE.md`](../../packages/spec/specs/TOKEN_PROFILE.md)
- **Plan:** [`proposals/jwt-access-tokens/PLAN.md`](../../proposals/jwt-access-tokens/PLAN.md)

## Context

People keep asking for JWT support. The requests come from three places:

1. **Native clients** (iOS, Android, desktop, command-line tools) that don't have a cookie jar a
   server can rely on, and expect `Authorization: Bearer`.
2. **Other services** (a second API, a worker, an API gateway, a database with row-level
   security) that need to know who the user is without calling back into the SelfAuth app on
   every request.
3. **Frontends on another domain** that can't share a first-party cookie with the API.

ADR 0008 made opaque, server-side sessions in an `HttpOnly` cookie the only browser strategy, and
left one door open: "Stateless tokens may be added later as an *API access-token profile* (an
optional capability), never as the default browser session." The spec also requires that
revocation takes effect for the very next request (AUTHN-SESS-006), which a token that is checked
only by its signature cannot do.

## Decision

Add an optional **token profile**, off by default, that issues:

- a short-lived **access token**, a JWT (RFC 7519) signed with an asymmetric key and typed
  `at+jwt` (RFC 9068), and
- an opaque, rotating **refresh token**, stored hashed, with reuse detection.

Both belong to a normal core **session** (kind `token`), so everything the spec already says
about sessions applies: idle and absolute expiry, listing and revoking sessions, logout-all,
password change and reset, account state changes, audit events.

The SelfAuth app that issued a token never trusts the signature alone. After verifying it, the app
loads the session named in the token's `sid` claim and applies the normal session rules, so
revocation stays immediate for its own API (AUTHN-SESS-006 holds).

Other services may verify tokens on their own using the published JWKS. They accept a documented,
bounded delay: a revoked token keeps working there until it expires, at most
`accessTokenTtlSeconds` (default 5 minutes, never more than 15).

Browser sessions do not change. The generated Vue, React and Next.js frontends keep using cookies,
and the token endpoint refuses browser origins unless the project allows them explicitly.

This is **not** an OAuth 2.0 authorization server or an OpenID Connect provider: no third-party
clients, no consent, no scopes, no ID tokens. The token endpoint is for the project's own clients.

## Consequences

- Native apps and other services get a standard format their tooling already understands.
- The project now has a signing key to manage. It lives in the environment, is validated at
  startup, and can be rotated (SEC-SECRET-003, SEC-SECRET-004).
- The signatures come from each platform's own cryptography (`node:crypto`, Go's `crypto/*`,
  the `cryptography` package for Python). The planned `jose`, `go-jose` and `PyJWT` were dropped
  during implementation: the verification order is SelfAuth's own code either way, and JWT parsing is
  where the well-known mistakes live (`alg: none`, algorithm confusion, missing audience checks).
  So the verifier is covered three ways: forged-token conformance cases, a random-edit test in
  each core, and tests where the Go and Python cores each verify the TypeScript core's tokens and
  the other way round.
- The data model gains a session `kind` and a refresh-token table, so existing projects need a
  migration when they turn the profile on.
- The issuing app still does one session lookup per request. The profile is about transport and
  interoperability, not about removing that lookup.

## Alternatives considered

- **JWT as the browser session** (replacing cookies). Rejected for the reasons in ADR 0008:
  revocation needs server state anyway, tokens end up in `localStorage`, and claims leak.
- **Opaque bearer tokens only** (the "API access tokens" sketch in
  `OPTIONAL_CAPABILITIES.md`). Simpler and fully revocable, and still worth doing later for
  long-lived personal access tokens. But other services can't verify them without calling the
  app, which is the main reason people ask for JWT.
- **Long-lived JWTs with a deny-list.** Rejected: the deny-list is server state, and every
  verifier must consult it, which removes the benefit.
- **Signature-only verification in the issuing app** (no session lookup). Rejected: it breaks
  AUTHN-SESS-006, so logout, password reset and suspension would lag by up to the token lifetime.
- **HS256 (shared secret).** Rejected as an option: every service that verifies a token could also
  mint one, and mixing symmetric and asymmetric keys invites algorithm-confusion bugs.
- **Becoming an OAuth 2.0 / OIDC provider.** Out of scope. Projects that need third-party clients
  should use a dedicated authorization server.
