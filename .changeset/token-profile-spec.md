---
"@selfauth/spec": minor
"@selfauth/conformance": minor
---

The specification gains an optional token profile (`TOKEN_PROFILE.md`, ADR 0030): short-lived JWT access tokens and rotating, single-use refresh tokens for native clients and other services, backed by server-side sessions so revocation stays immediate for the issuing app. No backend implements it yet, and nothing changes for existing projects.

`@selfauth/spec`: the configuration schema accepts an optional `authentication.tokens` block (off by default; issuer and audience required when enabled) and `authentication.rateLimit.tokenRefresh`. Configurations without them resolve exactly as before.

`@selfauth/conformance`: cases and verification entries can declare `requires` (the `tokens` capability for now), and an adapter record lists the `capabilities` it implements. `runSuite`, `evaluateLevels`, `checkSignoffs` and the generated conformance documents leave out what an adapter doesn't claim. The 29 `CT-JWT-*` cases describe the profile; the runner executes them once the first adapter implements it.
