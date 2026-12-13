---
"@selfauth/cli": patch
"selfauth": patch
---

Fastify now claims the production profile on PostgreSQL, like Express, after a review against the Express adapter (docs/security-review.md). Fixes from that review:

- `selfauth add --tokens` on Express and Fastify: the generated setup now passes `SELFAUTH_TOKEN_SIGNING_KEY` (and the previous key) to SelfAuth. Before, the app refused to start even with the key set.
- Generated Fastify apps keep Node's 300-second limit on receiving a request (Fastify turns it off by default), and `selfAuthServerOptions()` sets it for `selfauth add`.
- Generated Fastify apps answer a URL that can't be decoded, or an over-long path parameter, with the SelfAuth error envelope and a request id instead of Fastify's own error body.
- Generated Express and Fastify apps answer a request body they can't read (an unsupported charset, a body that won't decompress, a wrong `Content-Length`) with `400 VALIDATION_FAILED` instead of `500`, and no longer log it as a server error.
