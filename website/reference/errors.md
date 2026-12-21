---
title: Error codes
description: Every error code the SelfAuth API returns, with its HTTP status, when it happens and how to handle it. The error envelope, the token routes, why some codes are vague, and how to return the same errors from your own routes.
keywords: [error codes, INVALID_CREDENTIALS, UNAUTHENTICATED, FORBIDDEN, CSRF_FAILED, RATE_LIMITED, TOKEN_INVALID, error envelope]
---

# Error codes

## The envelope

Every failed request returns JSON shaped like this:

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Enter a valid email address.",
    "requestId": "5279814e-a4a1-40f1-a26e-48985521adfd",
    "details": [{ "field": "email", "issue": "invalid_format" }]
  }
}
```

That's `POST /auth/register` with `"email":"nope"`. A wrong password at sign-in has no `details`:

```json
{"error":{"code":"INVALID_CREDENTIALS","message":"Email or password is incorrect.","requestId":"0c8a52f1-93aa-4584-8914-8ad02f229c85"}}
```

| Field | Meaning |
| --- | --- |
| `code` | A stable machine-readable code from the table below. Branch on this. |
| `message` | A human-readable sentence. It may change or be localized: never compare it |
| `requestId` | The same id as the `X-Request-Id` response header. Quote it when you look in the logs |
| `details` | Only for `VALIDATION_FAILED` and `PASSWORD_POLICY_VIOLATION`. Describes only the input the client sent |

Errors are never more specific than the table allows: there is no "user not found" versus "wrong password", and no "token expired" versus "token already used".

## The codes

| Code | HTTP | When | How to handle it |
| --- | :---: | --- | --- |
| `VALIDATION_FAILED` | 400 | Malformed or missing input, or malformed JSON | Show the field problems from `details` |
| `PASSWORD_POLICY_VIOLATION` | 400 | The password breaks the policy (too short, too long, too common) | Show the rule from `details` |
| `TOKEN_INVALID` | 400 | A one-time token failed: expired, already used, or unknown. Always the same code | Ask the user to request a new link |
| `INVALID_CREDENTIALS` | 401 | Unknown user, deleted user or wrong password. Identical for all causes | Show "email or password is incorrect" |
| `UNAUTHENTICATED` | 401 | No valid session for a protected operation | Send the user to sign in |
| `EMAIL_NOT_VERIFIED` | 403 | The password is correct but the account is `pending` | Offer to resend the verification email |
| `ACCOUNT_UNAVAILABLE` | 403 | The password is correct but the account is `suspended` or `disabled` | Tell the user to contact support |
| `FORBIDDEN` | 403 | Signed in but not permitted | Show "not allowed" |
| `REAUTHENTICATION_REQUIRED` | 403 | The operation needs a recent password entry (admin routes) | Ask the user to sign in again |
| `CSRF_FAILED` | 403 | The origin or CSRF header check failed | Send the `X-SelfAuth-CSRF` header; check trusted origins. See [Troubleshooting](/help/troubleshooting#403-csrf_failed) |
| `NOT_FOUND` | 404 | The resource does not exist, or the user may not know it exists | Show "not found" |
| `EMAIL_TAKEN` | 409 | Registering a known email, only when `registration.revealExistingEmail` is on | Tell the user to sign in |
| `CONFLICT` | 409 | A state conflict, for example removing the last administrator | Show the conflict |
| `PAYLOAD_TOO_LARGE` | 413 | The body is larger than `http.bodyLimitBytes` | Send less data |
| `RATE_LIMITED` | 429 | A rate limit was exceeded. The `Retry-After` header says how many seconds to wait | Wait, then retry |
| `INTERNAL_ERROR` | 500 | An unexpected failure. No internals are exposed | Retry later; look the `requestId` up in the server log |

The frontend client adds two codes of its own: `NETWORK_ERROR` when the request didn't complete, and `UNEXPECTED_RESPONSE` when the server's answer wasn't understood.

## With access tokens

The [token routes](./http#access-tokens) use the same envelope and codes. What to expect from each:

| Situation | Answer | What the client should do |
| --- | --- | --- |
| `POST /auth/token` with a wrong password, an unverified or a suspended account | The same codes as `/auth/login` | As for login |
| `POST /auth/token` from a browser (`Origin` or `Sec-Fetch-Site` sent) whose origin isn't in `tokens.allowedBrowserOrigins` | `403 CSRF_FAILED` | Use the session cookie in browsers |
| An access token that is malformed, changed, expired, signed with an unknown key, or whose session has ended | `401 UNAUTHENTICATED` with `WWW-Authenticate: Bearer error="invalid_token"` | Refresh once, then sign in again |
| `POST /auth/token/refresh` with a refresh token that is unknown, used, expired or revoked | `401 UNAUTHENTICATED`, the same for every cause. A used one also ends its session | Sign in again; never retry with the same token |
| Too many refreshes from one address (`rateLimit.tokenRefresh`) | `429 RATE_LIMITED` with `Retry-After` | Wait, then retry |
| Any token route while `tokens.enabled` is off | `404 NOT_FOUND` | Turn the profile on |

`POST /auth/token/revoke` always answers `204`, so it can't be used to test whether a refresh token exists.

## Why some codes are vague

Nobody should be able to tell whether an email has an account. So the codes that could give that away stay vague:

- `INVALID_CREDENTIALS` is the same for an unknown email, a deleted account and a wrong password.
- `EMAIL_NOT_VERIFIED` and `ACCOUNT_UNAVAILABLE` only appear after the password has been verified, so they tell someone who doesn't know the password nothing.
- `EMAIL_TAKEN` exists only as an opt-in trade-off.
- Registration, password reset requests and verification resends answer `202` whatever the email.

## Handling errors in your own routes

Return your own errors in the same envelope so clients can treat them like SelfAuth's:

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "item is required.", "requestId": "..." } }
```

Each backend has a helper that writes it:

| Backend | Helper |
| --- | --- |
| Express, Fastify, Next.js | `throw new HttpError(400, "VALIDATION_FAILED", "item is required.")` from `src/http/errors.ts` |
| Gin | `httpx.WriteError(c, http.StatusBadRequest, auth.ValidationFailed, "item is required.", nil)` |
| Flask | `raise errors.AuthError(errors.VALIDATION_FAILED, "item is required.")` from `app/auth/errors.py`; the status follows from the code |

The request id is added for you. An exception you don't catch becomes `500 INTERNAL_ERROR`, with the details in the server log and none in the response. Don't put stack traces, SQL or file paths in your own messages either.
