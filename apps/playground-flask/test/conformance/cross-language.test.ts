import type { Driver } from "@selfauth/conformance";
import { APP_BASE_URL } from "@selfauth/conformance";
import { parseConfig, TOKEN_ALGORITHMS } from "@selfauth/spec";
import { afterAll, describe, expect, it } from "vitest";
import { ManualClock } from "../../../playground/src/auth/core/clock.ts";
import {
  AccessTokens,
  loadSigningKey,
  TokenKeyRing,
} from "../../../playground/src/auth/core/tokens.ts";
import { flaskDriver } from "./driver.ts";
import { startHarness } from "./harness.ts";

/**
 * The Python and TypeScript token implementations must agree byte for byte: a token the Flask app issues
 * verifies with the TypeScript verifier, and a token the TypeScript issuer signs with the same key
 * authenticates a request to the Flask app (JWT-AT-001…004, JWT-VERIFY-001, JWT-KEY-004).
 */
const harness = await startHarness();
afterAll(() => harness.close());

const PASSWORD = "correct horse battery staple";

describe.concurrent("access tokens across Python and TypeScript", () => {
  for (const algorithm of TOKEN_ALGORITHMS) {
    it(`${algorithm}: each side verifies the other's tokens`, async () => {
      const config = parseConfig({
        adapter: { backend: "flask", database: "postgresql", orm: "none" },
        authentication: {
          tokens: {
            enabled: true,
            algorithm,
            issuer: "https://auth.example.test",
            audience: "cross-language",
            claims: { email: true, roles: true },
          },
        },
      });
      const driver: Driver = await flaskDriver(
        harness.port,
        "memory",
      )({
        config,
        environment: "development",
        given: [
          { user: "alice", email: "alice@example.test", password: PASSWORD, state: "active" },
        ],
        appBaseUrl: APP_BASE_URL,
      });
      try {
        const base = config.http.basePath;
        const login = await driver.request({
          method: "POST",
          path: `${base}/token`,
          headers: { "content-type": "application/json" },
          body: { email: "alice@example.test", password: PASSWORD },
        });
        expect(login.status).toBe(200);
        const pyToken = (login.body as { accessToken: string }).accessToken;

        // The same private key, loaded by the TypeScript implementation.
        const keys = await driver.tokenKeys!();
        const key = loadSigningKey(keys.current, algorithm);
        const tokens = new AccessTokens(
          new TokenKeyRing(key),
          config.authentication.tokens!,
          new ManualClock(),
        );

        // Both sides derive the same kid and publish the same public key.
        const jwks = await driver.request({
          method: "GET",
          path: `${base}/.well-known/jwks.json`,
          headers: {},
        });
        expect(jwks.body).toEqual({ keys: [key.publicJwk] });

        // Python → TypeScript.
        const claims = tokens.verify(pyToken);
        expect(claims).toMatchObject({
          iss: "https://auth.example.test",
          aud: "cross-language",
          sub: driver.fixtures["alice"]!.id,
          email: "alice@example.test",
          roles: ["user"],
        });

        // TypeScript → Python: a token for the same session, signed by TypeScript, authenticates.
        const tsToken = tokens.issue({ sub: claims!.sub, sid: claims!.sid });
        expect(tsToken).not.toBe(pyToken);
        const me = await driver.request({
          method: "GET",
          path: `${base}/me`,
          headers: { authorization: `Bearer ${tsToken}` },
        });
        expect(me.status).toBe(200);
        expect((me.body as { session: { id: string } }).session.id).toBe(claims!.sid);

        // A one-character change on either side is refused by the other.
        const tampered = `${tsToken.slice(0, -2)}${tsToken.endsWith("AA") ? "BB" : "AA"}`;
        const refused = await driver.request({
          method: "GET",
          path: `${base}/me`,
          headers: { authorization: `Bearer ${tampered}` },
        });
        expect(refused.status).toBe(401);
        expect(
          tokens.verify(`${pyToken.slice(0, -2)}${pyToken.endsWith("AA") ? "BB" : "AA"}`),
        ).toBe(null);
      } finally {
        await driver.close?.();
      }
    }, 30_000);
  }
});
