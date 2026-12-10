import { generateKeyPairSync, randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseConfig } from "@selfauth/spec";
import { describe, expect, it } from "vitest";
import { createAuth, ManualClock, MemoryAuthStore, MemoryMailer } from "../src/auth/index.ts";
import {
  AccessTokens,
  bearerToken,
  jwkThumbprint,
  loadKeyRing,
  loadSigningKey,
  TokenKeyError,
  TokenKeyRing,
  type TokenAlgorithm,
} from "../src/auth/core/tokens.ts";
import { loadEnv } from "../src/config/env.ts";
import { getRequestId } from "../src/http/request-id.ts";
import { TEST_BASE_URL, testSigningJwk } from "./helpers.ts";

/** Token profile: signing keys (JWT-KEY-001/002), the JWKS and access token checks. */

const tokenConfig = (extra: Record<string, unknown> = {}) =>
  parseConfig({
    adapter: { backend: "express", database: "memory", orm: "none" },
    authentication: {
      tokens: { enabled: true, issuer: "https://api.example.test", audience: "example", ...extra },
    },
  });

const json = (value: unknown) => JSON.stringify(value);

describe("signing keys (JWT-KEY-002)", () => {
  it.each(["ES256", "EdDSA", "RS256"] as const)("accepts a private %s key", (algorithm) => {
    const key = loadSigningKey(json(testSigningJwk(algorithm)), algorithm);
    expect(key.algorithm).toBe(algorithm);
    expect(key.kid).toBe(jwkThumbprint(key.publicJwk));
    // Public members only (JWT-KEY-004).
    for (const member of ["d", "p", "q", "dp", "dq", "qi", "k"])
      expect(key.publicJwk).not.toHaveProperty(member);
    expect(key.publicJwk).toMatchObject({ alg: algorithm, use: "sig" });
  });

  it("computes the RFC 7638 thumbprint", () => {
    // The example key of RFC 7638 §3.1 and its published thumbprint.
    const jwk = {
      kty: "RSA",
      n: "0vx7agoebGcQSuuPiLJXZptN9nndrQmbXEps2aiAFbWhM78LhWx4cbbfAAtVT86zwu1RK7aPFFxuhDR1L6tSoc_BJECPebWKRXjBZCiFV4n3oknjhMstn64tZ_2W-5JsGY4Hc5n9yBXArwl93lqt7_RN5w6Cf0h4QyQ5v-65YGjQR0_FDW2QvzqY368QQMicAtaSqzs8KJZgnYb9c7d0zgdAZHzu6qMQvRL5hajrn1n91CbOpbISD08qNLyrdkt-bFTWhAI4vMQFh6WeZu0fM4lFd2NcRwr3XPksINHaQ-G_xBniIqbw0Ls1jF44-csFCur-kEgU8awapJzKnqDKgw",
      e: "AQAB",
      alg: "RS256",
      kid: "2011-04-29",
    };
    expect(jwkThumbprint(jwk)).toBe("NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs");
  });

  it("refuses a missing key", () => {
    expect(() => loadKeyRing("ES256", undefined, undefined)).toThrow(
      /SELFAUTH_TOKEN_SIGNING_KEY is required/,
    );
  });

  it("refuses a value that is not a JSON Web Key", () => {
    expect(() => loadSigningKey("not json", "ES256")).toThrow(/not a JSON Web Key/);
    expect(() => loadSigningKey("[1,2]", "ES256")).toThrow(/not a JSON Web Key/);
    expect(() => loadSigningKey(json({ kty: "EC", crv: "P-256", d: "x" }), "ES256")).toThrow(
      /can't be parsed/,
    );
  });

  it("refuses a public key", () => {
    const publicOnly = testSigningJwk("ES256");
    delete publicOnly.d;
    expect(() => loadSigningKey(json(publicOnly), "ES256")).toThrow(/not a private key/);
  });

  it("refuses a key for another algorithm", () => {
    expect(() => loadSigningKey(json(testSigningJwk("EdDSA")), "ES256")).toThrow(/P-256/);
    expect(() => loadSigningKey(json(testSigningJwk("ES256")), "EdDSA")).toThrow(/Ed25519/);
    expect(() => loadSigningKey(json(testSigningJwk("ES256")), "RS256")).toThrow(/RSA/);
  });

  it("refuses keys weaker than the minimum", () => {
    const p384 = generateKeyPairSync("ec", { namedCurve: "P-384" }).privateKey;
    expect(() => loadSigningKey(json(p384.export({ format: "jwk" })), "ES256")).toThrow(/P-256/);
    // A fixed, deliberately weak test key: only here to prove it is refused.
    const rsa1024 = readFileSync(new URL("./fixtures/rsa-1024.jwk.json", import.meta.url), "utf8");
    expect(() => loadSigningKey(rsa1024, "RS256")).toThrow(/2048 bits/);
  });

  it("refuses a previous key that does not fit either", () => {
    expect(() =>
      loadKeyRing("ES256", json(testSigningJwk("ES256")), json(testSigningJwk("EdDSA"))),
    ).toThrow(/SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS/);
  });
});

describe("where the key comes from (JWT-KEY-001)", () => {
  const options = (config = tokenConfig()) => ({
    config,
    store: new MemoryAuthStore(),
    mailer: new MemoryMailer(),
    appBaseUrl: new URL(TEST_BASE_URL),
    nodeEnv: "test" as const,
    requestId: getRequestId,
  });

  it("reads the keys from the environment only", () => {
    const current = json(testSigningJwk());
    const env = loadEnv({
      SELFAUTH_APP_BASE_URL: TEST_BASE_URL,
      SELFAUTH_TOKEN_SIGNING_KEY: current,
    });
    expect(env.tokenSigningKey).toBe(current);
    expect(env.tokenSigningKeyPrevious).toBeUndefined();
    // The configuration file has nowhere to put a key.
    expect(() => tokenConfig({ signingKey: current })).toThrow();
  });

  it("refuses to start with the profile on and no usable key", () => {
    expect(() => createAuth(options())).toThrow(TokenKeyError);
    expect(() =>
      createAuth({ ...options(), tokenSigningKey: json(testSigningJwk("EdDSA")) }),
    ).toThrow(TokenKeyError);
    const auth = createAuth({ ...options(), tokenSigningKey: json(testSigningJwk("ES256")) });
    expect(auth.tokens?.keys.jwks().keys).toHaveLength(1);
  });

  it("needs no key while the profile is off", () => {
    const off = parseConfig({ adapter: { backend: "express", database: "memory", orm: "none" } });
    expect(createAuth(options(off)).tokens).toBeUndefined();
  });
});

describe("access tokens (JWT-VERIFY-001/002)", () => {
  const setup = (algorithm: TokenAlgorithm = "ES256") => {
    const clock = new ManualClock();
    const ring = new TokenKeyRing(loadSigningKey(testSigningJwk(algorithm), algorithm));
    const config = tokenConfig({ algorithm }).authentication.tokens!;
    return { clock, ring, tokens: new AccessTokens(ring, config, clock) };
  };

  it.each(["ES256", "EdDSA", "RS256"] as const)("round-trips a %s token", (algorithm) => {
    const { tokens } = setup(algorithm);
    const claims = tokens.verify(tokens.issue({ sub: "user", sid: "session" }));
    expect(claims).toMatchObject({ sub: "user", sid: "session", aud: "example" });
    expect(claims!.exp - claims!.iat).toBe(300);
  });

  it("verifies tokens of the previous key and signs with the current one (JWT-KEY-003)", () => {
    const { ring, tokens } = setup();
    const old = tokens.issue({ sub: "user", sid: "session" });
    const previous = ring.current;
    ring.replace(loadSigningKey(testSigningJwk(), "ES256"), previous);
    expect(tokens.verify(old)).not.toBeNull();
    const fresh = tokens.issue({ sub: "user", sid: "session" });
    const kid = JSON.parse(Buffer.from(fresh.split(".")[0]!, "base64url").toString()).kid;
    expect(kid).toBe(ring.current.kid);
    expect(ring.jwks().keys.map((k) => k.kid)).toEqual([ring.current.kid, previous.kid]);
  });

  it("never accepts a token with any character changed", () => {
    const { tokens } = setup();
    const token = tokens.issue({ sub: "user", sid: "session" });
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.";
    const bytes = (t: string) => t.split(".").map((part) => Buffer.from(part, "base64url"));
    for (let i = 0; i < 2000; i++) {
      const at = randomInt(token.length);
      const changed =
        token.slice(0, at) + alphabet[randomInt(alphabet.length)] + token.slice(at + 1);
      if (tokens.verify(changed) === null) continue;
      // Only an edit of the unused low bits of a segment's last character decodes to the same bytes.
      const [a, b] = [bytes(token), bytes(changed)];
      expect(a.length === b.length && a.every((part, j) => part.equals(b[j]!))).toBe(true);
    }
  });

  it("reads only the Bearer scheme (JWT-AT-007)", () => {
    expect(bearerToken(undefined)).toBeUndefined();
    expect(bearerToken("Bearer abc.def.ghi")).toBe("abc.def.ghi");
    expect(bearerToken("bearer abc")).toBe("abc");
    expect(bearerToken("Basic dXNlcjpwYXNz")).toBe("");
    expect(bearerToken("Bearer a b")).toBe("");
  });
});
