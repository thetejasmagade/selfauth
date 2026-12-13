---
"@selfauth/cli": patch
"selfauth": patch
---

Next.js now claims the production profile on PostgreSQL, after a review against the Express adapter (docs/security-review.md). A generated Next.js server now refuses to start in production when `http.trustProxy` is `false`: route handlers can't see the connection, so every visitor would share one per-address rate-limit bucket and one visitor could lock everyone out of signing in. The generated configuration already sets `1`; `selfauth doctor` says so too.
