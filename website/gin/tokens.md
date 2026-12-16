---
title: Use tokens from a mobile app or another service
description: Turn on SelfAuth's access tokens in a Gin project, sign in for a token pair with curl, call your API with a bearer token, refresh and revoke, and build a mobile or desktop client that keeps the refresh token safe.
keywords: [access token, refresh token, JWT, bearer token, mobile app, gin, selfauth keys generate, --tokens, React Native, iOS Keychain, Android Keystore]
---

# Use tokens from a mobile app or another service

Use this page when a mobile app, a desktop app, a command-line tool or another server calls your API. Websites keep the session cookie, and the generated frontends use it. Those other clients can't hold an `HttpOnly` cookie well, so SelfAuth offers **access tokens**: the client signs in once and gets a short-lived access token (5 minutes) plus a refresh token that buys a new pair. This page turns them on in a Gin project and walks through the flow with `curl`, then shows a client. You need no earlier chapter.

Your own endpoints don't change. `a.RequireAuth()` accepts a token wherever it accepts a cookie.

## Turn tokens on

For a new project, answer yes to "Will mobile apps or other services call this API?" when `selfauth init` asks, or pass `--tokens`:

```bash
npx selfauth init my-api --backend gin --database sqlite --tokens -y
```

For the project you already have, add this under `authentication` in `selfauth.config.json`:

```json
"tokens": {
  "enabled": true,
  "issuer": "http://localhost:3000",
  "audience": "my-api"
}
```

`issuer` is your API's address and `audience` a name for the apps that use it. Both end up in every token.

Then create the signing key. It's a secret, like a password, and it goes in `.env` (then load it into your shell, as in [chapter 1](./create-project)):

```bash
npx selfauth keys generate >> .env
```

The command prints a comment with the public key and one line for `.env`:

```text
SELFAUTH_TOKEN_SIGNING_KEY='{"kty":"EC","x":"tFyy…","y":"R_u2…","crv":"P-256","d":"CILA…"}'
```

The Go server reads the environment, not `.env`, so load the file again and restart:

```bash
set -a; source .env; set +a
go run ./cmd/server
```

Without the key the server refuses to start, and says why. `npx selfauth doctor` checks the key the same way.

## Sign in for tokens

An app signs in at `POST /auth/token` instead of `/auth/login`. No cookie jar and no CSRF header: a request that carries its token in a header can't be forged by another website.

```bash
curl -s localhost:3000/auth/token -H 'Content-Type: application/json' \
  -d '{"email":"maya@example.com","password":"correct horse battery staple"}'
```

```json
{"tokenType":"Bearer","accessToken":"eyJhbGciOiJFUzI1NiIsImtpZCI6ImUwbzZq…","expiresIn":300,"refreshToken":"sart_RciLF2Zblk2T2ON-lPATG-mIBO9wHrzZltknDMhURKY","user":{"id":"df414524-c402-47f8-95b9-ed4f863e3ebd","email":"maya@example.com","emailVerified":true,"state":"active","roles":["user"],"permissions":[]}}
```

(The access token is shortened here; yours is about 470 characters.)

- **`accessToken`** is a JWT that proves who Maya is for the next `expiresIn` seconds.
- **`refreshToken`** gets a new pair later. It's a random value, not a JWT, and it works only once.

Put them in variables for the rest of the page, pasting your own values:

```bash
ACCESS='eyJhbGciOiJFUzI1NiIs…'
REFRESH='sart_RciLF2Zblk2T2ON-lPATG-mIBO9wHrzZltknDMhURKY'
```

Token sign-in refuses requests from a browser, which an `Origin` header gives away:

```bash
curl -s localhost:3000/auth/token -H 'Content-Type: application/json' -H 'Origin: http://localhost:5173' \
  -d '{"email":"maya@example.com","password":"correct horse battery staple"}'
```

```json
{"error":{"code":"CSRF_FAILED","message":"Request origin could not be verified.","requestId":"33f070eb-864f-47d8-9f89-5a0da0f4342d"}}
```

That's deliberate. Any script on a web page can read tokens kept in browser storage, which is exactly what the `HttpOnly` cookie prevents. Websites keep using the cookie.

## Call your API with the access token

Send it in the `Authorization` header:

```bash
curl -s localhost:3000/api/hello -H "Authorization: Bearer $ACCESS"
```

```json
{"database":"connected","hello":"maya@example.com"}
```

That's the endpoint from [chapter 4](./endpoints), unchanged:

```go
api.GET("/hello", a.RequireAuth(), func(c *gin.Context) {
```

The guard took the token instead of a cookie, and `a.Context(c)` is Maya either way. Every SelfAuth route that needs a signed-in user takes the token too. The session list shows how she signed in:

```bash
curl -s localhost:3000/auth/sessions -H "Authorization: Bearer $ACCESS"
```

```json
{"sessions":[{"id":"f1c5c3e1-9deb-4169-8a18-f9371c735d3c","kind":"token","current":true,"createdAt":"2026-12-11T07:33:49.136Z","lastSeenAt":"2026-12-11T07:33:49.136Z","userAgent":"curl/8.5.0"}]}
```

A token session is a session like any other: signing out everywhere, a password reset or suspending the account ends it at once, and the next request with its access token is refused. A token that's been changed, has expired or belongs to an ended session gets a `401`:

```text
HTTP/1.1 401 Unauthorized
Www-Authenticate: Bearer error="invalid_token"
{"error":{"code":"UNAUTHENTICATED","message":"Authentication required.","requestId":"23c22bf4-c81f-4684-9ee5-a6b913dbefa0"}}
```

## Refresh before it expires

After 5 minutes the access token stops working. The app trades its refresh token for a new pair:

```bash
curl -s localhost:3000/auth/token/refresh -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH\"}"
```

```json
{"tokenType":"Bearer","accessToken":"eyJhbGciOiJFUzI1NiIsImtpZCI6ImUwbzZq…","expiresIn":300,"refreshToken":"sart_6Zok6lWY_ikwgDBLDRBXmm57YSl-FIiE6xfN4FZ6Qc4"}
```

The old refresh token is now used up. Run the same command again:

```json
{"error":{"code":"UNAUTHENTICATED","message":"Authentication required.","requestId":"ad53b704-67c9-4883-b497-3f3197f0b326"}}
```

A used refresh token coming back means someone may have copied it, so SelfAuth ends the whole session: the new tokens from a moment ago stop working too, and Maya has to sign in again. The server records this as the security event `auth.token.reuse_detected`.

## Sign out

```bash
curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/auth/token/revoke \
  -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$REFRESH\"}"
```

```text
204
```

The answer is always `204`, whatever the token. The session is gone, and its access token is refused from the next request on. `POST /auth/logout` with the `Authorization` header does the same.

## In your app

The rules for a client, in the order they matter:

1. **Keep the refresh token in the platform's secure storage**: the Keychain on iOS and macOS, the Android Keystore (for example through `EncryptedSharedPreferences` or DataStore with a Keystore key), the Windows Credential Manager. In React Native, `expo-secure-store` or `react-native-keychain` use these. Never a plain file, `AsyncStorage` or a log line.
2. **Keep the access token in memory only.** It lasts 5 minutes, and getting a new one is one request.
3. **Save the new refresh token before you use the new access token.** If the app is killed between the two, it still has a refresh token that works.
4. **Refresh one request at a time.** When two requests refresh with the same token at once, the second one looks like a stolen token, and SelfAuth signs the user out. Make every caller wait for the one refresh in flight.
5. **When refresh fails, sign in again.** Don't retry with the same token.

This client follows those rules. It uses only `fetch`, so it works in React Native, Electron and Node.js. You pass it the storage:

```ts
// A minimal token client: works in React Native, Electron, Node.js and other runtimes with fetch.
// Storage is yours to provide: the platform's secure storage for the refresh token.
interface SecureStore {
  get(): Promise<string | null>;
  set(refreshToken: string | null): Promise<void>;
}

interface TokenPair {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
}

export class TokenClient {
  private accessToken: string | null = null;
  private expiresAt = 0;
  private refreshing: Promise<void> | null = null;
  private readonly api: string;
  private readonly store: SecureStore;

  constructor(api: string, store: SecureStore) {
    this.api = api;
    this.store = store;
  }

  async signIn(email: string, password: string): Promise<void> {
    const res = await fetch(`${this.api}/auth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) throw new Error((await res.json()).error.code);
    await this.keep(await res.json());
  }

  /** fetch() for your API, with the access token, refreshed first when it is about to expire. */
  async fetch(path: string, init: RequestInit = {}): Promise<Response> {
    if (Date.now() > this.expiresAt - 30_000) await this.refresh();
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${this.accessToken}`);
    return fetch(`${this.api}${path}`, { ...init, headers });
  }

  async signOut(): Promise<void> {
    const refreshToken = await this.store.get();
    await this.store.set(null);
    this.accessToken = null;
    if (refreshToken) {
      await fetch(`${this.api}/auth/token/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
    }
  }

  /** One refresh at a time: a refresh token is single-use, and a second use signs the user out. */
  private refresh(): Promise<void> {
    this.refreshing ??= (async () => {
      const refreshToken = await this.store.get();
      if (!refreshToken) throw new Error("signed out");
      const res = await fetch(`${this.api}/auth/token/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        await this.store.set(null); // the session is over: sign in again
        throw new Error("signed out");
      }
      await this.keep(await res.json());
    })().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async keep(pair: TokenPair): Promise<void> {
    await this.store.set(pair.refreshToken); // save the new refresh token before anything else
    this.accessToken = pair.accessToken;
    this.expiresAt = Date.now() + pair.expiresIn * 1000;
  }
}
```

Use it like this:

```ts
const client = new TokenClient("https://api.example.com", secureStore);
await client.signIn(email, password);
const res = await client.fetch("/api/hello");
```

Native iOS and Android apps follow the same steps with `URLSession` or OkHttp.

## Let another service check the tokens

Your other services can verify an access token without calling this API, using the public keys at `GET /auth/.well-known/jwks.json`. [Verify tokens in another service](/reference/verify-tokens) has tested code for TypeScript, Go and Python, and explains the one catch: a service that only checks the signature keeps accepting a token for up to 5 minutes after its session ends.

## Before production

- Set `issuer` to your API's `https://` address. `npx selfauth doctor` reports an `http://` issuer when `APP_ENV` is `production`.
- Put the key in your host's secret settings, not in the repository. [Rotate it](/reference/access-tokens#rotate-the-key) with `SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS`, so tokens signed with the old key keep working until they expire.
- Lifetimes, clock skew and the optional email and role claims are in the [configuration reference](/reference/config-file#access-tokens).

## If something went wrong

- **The server won't start: `SELFAUTH_TOKEN_SIGNING_KEY is required when authentication.tokens.enabled is true (JWT-KEY-002)`.** Run `npx selfauth keys generate >> .env` and load `.env` again, then restart.
- **`SELFAUTH_TOKEN_SIGNING_KEY must be an EC key on curve P-256 for ES256 (JWT-KEY-002)`.** The key doesn't match `tokens.algorithm`. Generate one with `--algorithm` set to the same value.
- **`404 NOT_FOUND` from `/auth/token`.** Tokens aren't turned on: `tokens.enabled` is missing or `false`, or the server hasn't been restarted.
- **`CSRF_FAILED` from `/auth/token`.** The request came from a browser. Use the cookie there, or, if a browser client needs tokens, list its origin in `tokens.allowedBrowserOrigins`.
- **`UNAUTHENTICATED` from `/auth/token/refresh` right after a refresh worked.** The same refresh token was sent twice, often by two requests refreshing at once. The session has ended; sign in again, and make the app refresh one request at a time.

Back to the [Gin guide](./), or see [Verify tokens in another service](/reference/verify-tokens) to check the tokens somewhere else.
