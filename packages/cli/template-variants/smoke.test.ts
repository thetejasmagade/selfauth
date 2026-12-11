import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { createApp } from "../src/app.ts";
import { createAuth, MemoryAuthStore, MemoryMailer, syncRoles } from "../src/auth/index.ts";
import { localDevelopmentConfig } from "../src/config/dev-config.ts";
import { loadEnv } from "../src/config/env.ts";
import { getRequestId } from "../src/http/request-id.ts";
import { mountRoutes } from "../src/routes/index.ts";
import { config as baseConfig } from "../src/config/selfauth.config.ts";

/**
 * Smoke tests for the authentication wiring of THIS project, run with `npm test`. They use
 * your real configuration, routes and app, an in-memory store and a capturing mailer, so they
 * need no database and send no email. They are yours: extend them with your own routes and
 * rules. They check wiring, not the security internals the SelfAuth conformance suite covers.
 */
const PASSWORD = "correct horse battery staple";
const EMAIL = "smoke@example.test";

// Plain-http local requests cannot use Secure / __Host- cookies, as in `npm run dev`.
const config = localDevelopmentConfig(baseConfig);
const env = loadEnv({ NODE_ENV: "test", SELFAUTH_APP_BASE_URL: "http://localhost:5173" });

let baseUrl = "";
let close: () => Promise<void>;
const mailer = new MemoryMailer();

// The token profile (authentication.tokens), when it is on: a throwaway signing key for this run.
const tokens = config.authentication.tokens?.enabled === true;
function testSigningKey(algorithm: string): string {
  const pair =
    algorithm === "EdDSA"
      ? generateKeyPairSync("ed25519")
      : algorithm === "RS256"
        ? generateKeyPairSync("rsa", { modulusLength: 2048 })
        : generateKeyPairSync("ec", { namedCurve: "P-256" });
  return JSON.stringify(pair.privateKey.export({ format: "jwk" }));
}

before(async () => {
  const store = new MemoryAuthStore();
  await syncRoles(store, config);
  const auth = createAuth({
    config,
    store,
    mailer,
    appBaseUrl: env.appBaseUrl,
    nodeEnv: "test",
    requestId: getRequestId,
    ...(tokens ? { tokenSigningKey: testSigningKey(config.authentication.tokens!.algorithm) } : {}),
  });
  const server = createApp({
    env,
    config,
    auth,
    mount: (app, a) => mountRoutes(app, a, undefined),
  }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => new Promise((resolve) => server.close(() => resolve()));
});
after(() => close());

interface Reply {
  status: number;
  body: {
    error?: { code?: string };
    user?: { email?: string };
    accessToken?: string;
    refreshToken?: string;
    sessions?: { kind?: string }[];
  } | null;
  cookies: string[];
}

async function call(
  method: string,
  path: string,
  options: { body?: unknown; cookie?: string; csrf?: boolean; bearer?: string } = {},
): Promise<Reply> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      // A mobile app or another service (bearer): no browser headers. Otherwise what a
      // same-origin browser sends; `csrf: false` leaves out the protection header.
      ...(options.bearer !== undefined
        ? options.bearer
          ? { Authorization: `Bearer ${options.bearer}` }
          : {}
        : {
            "Sec-Fetch-Site": "same-origin",
            Origin: env.appBaseUrl.origin,
            ...(options.csrf === false ? {} : { "X-SelfAuth-CSRF": "1" }),
          }),
      ...(options.cookie ? { Cookie: options.cookie } : {}),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Reply["body"]) : null,
    cookies: response.headers.getSetCookie().map((c) => c.split(";")[0]!),
  };
}

describe("authentication wiring", () => {
  it("answers the health check", async () => {
    assert.equal((await call("GET", "/health")).status, 200);
  });

  it("refuses an anonymous request for the current user", async () => {
    const reply = await call("GET", "/auth/me");
    assert.equal(reply.status, 401);
    assert.equal(reply.body?.error?.code, "UNAUTHENTICATED");
  });

  it("refuses a state-changing request without the CSRF header", async () => {
    const reply = await call("POST", "/auth/logout", { body: {}, csrf: false });
    assert.equal(reply.status, 403);
    assert.equal(reply.body?.error?.code, "CSRF_FAILED");
  });

  it("denies unknown routes by default", async () => {
    assert.equal((await call("GET", "/no/such/route")).status, 404);
  });

  it("rejects a weak password", async () => {
    const reply = await call("POST", "/auth/register", {
      body: { email: "weak@example.test", password: "short" },
    });
    assert.equal(reply.status, 400);
    assert.equal(reply.body?.error?.code, "PASSWORD_POLICY_VIOLATION");
  });

  it("registers, verifies, signs in, reads the session and signs out", async () => {
    const register = await call("POST", "/auth/register", {
      body: { email: EMAIL, password: PASSWORD },
    });
    assert.ok(register.status < 300, `register answered ${register.status}`);
    assert.deepEqual(register.cookies, [], "registration must not sign anyone in by itself");

    const verification = mailer.lastTo(EMAIL);
    assert.ok(verification?.token, "a verification email with a token was sent");
    const verify = await call("POST", "/auth/email/verify", {
      body: { token: verification.token },
    });
    assert.ok(verify.status < 300, `verify answered ${verify.status}`);

    const wrong = await call("POST", "/auth/login", { body: { email: EMAIL, password: "wrong" } });
    const unknown = await call("POST", "/auth/login", {
      body: { email: "nobody@example.test", password: "wrong" },
    });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.body?.error?.code, unknown.body?.error?.code, "no account enumeration");

    const login = await call("POST", "/auth/login", { body: { email: EMAIL, password: PASSWORD } });
    assert.equal(login.status, 200);
    const cookie = login.cookies.join("; ");
    assert.ok(cookie, "login set a session cookie");

    const me = await call("GET", "/auth/me", { cookie });
    assert.equal(me.status, 200);
    assert.equal(me.body?.user?.email, EMAIL);

    const logout = await call("POST", "/auth/logout", { cookie, body: {} });
    assert.ok(logout.status < 300);
    assert.equal((await call("GET", "/auth/me", { cookie })).status, 401, "the session is revoked");
  });

  // A mobile app or another service: token login, a bearer request, refresh (the used refresh
  // token is refused and revokes the session), then revoke. Runs when authentication.tokens is on.
  it(
    "issues, refreshes and revokes access tokens",
    { skip: tokens ? false : "the token profile is off (authentication.tokens)" },
    async () => {
      const credentials = { email: EMAIL, password: PASSWORD };
      const pair = await call("POST", "/auth/token", { bearer: "", body: credentials });
      assert.equal(pair.status, 200);
      assert.ok(pair.body?.accessToken && pair.body.refreshToken);
      assert.deepEqual(pair.cookies, [], "token login sets no cookie");

      const me = await call("GET", "/auth/me", { bearer: pair.body.accessToken });
      assert.equal(me.body?.user?.email, EMAIL);
      const sessions = await call("GET", "/auth/sessions", { bearer: pair.body.accessToken });
      assert.ok(sessions.body?.sessions?.some((s) => s.kind === "token"));
      const browser = await call("POST", "/auth/token", { body: credentials });
      assert.equal(browser.body?.error?.code, "CSRF_FAILED", "browsers keep the cookie");

      const refreshed = await call("POST", "/auth/token/refresh", {
        bearer: "",
        body: { refreshToken: pair.body.refreshToken },
      });
      assert.equal(refreshed.status, 200);
      const reused = await call("POST", "/auth/token/refresh", {
        bearer: "",
        body: { refreshToken: pair.body.refreshToken },
      });
      assert.equal(reused.status, 401, "a used refresh token is refused");
      const afterReuse = await call("GET", "/auth/me", {
        bearer: refreshed.body?.accessToken ?? "",
      });
      assert.equal(afterReuse.status, 401, "reuse revoked the session");

      const second = await call("POST", "/auth/token", { bearer: "", body: credentials });
      const revoke = await call("POST", "/auth/token/revoke", {
        bearer: "",
        body: { refreshToken: second.body?.refreshToken },
      });
      assert.equal(revoke.status, 204);
      const revoked = await call("GET", "/auth/me", { bearer: second.body?.accessToken ?? "" });
      assert.equal(revoked.status, 401, "revoke ended the session");
    },
  );
});
