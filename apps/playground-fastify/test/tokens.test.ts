import { parseConfig } from "@selfauth/spec";
import { describe, expect, it } from "vitest";
import { createAuth, MemoryAuthStore, MemoryMailer } from "../src/auth/index.ts";
import { TokenKeyError } from "../src/auth/core/tokens.ts";
import { getRequestId } from "../src/http/request-id.ts";
import { TEST_BASE_URL, testSigningJwk } from "./helpers.ts";

/**
 * Token profile startup for the Fastify adapter (JWT-KEY-002). Key loading, the JWKS and the
 * verification order live in the shared core (apps/playground/test/tokens.test.ts covers them;
 * shared-files.test.ts keeps the core identical); this checks that this app's createAuth uses it.
 */
const config = (enabled: boolean) =>
  parseConfig({
    adapter: { backend: "fastify", database: "memory", orm: "none" },
    ...(enabled
      ? {
          authentication: {
            tokens: { enabled: true, issuer: "https://api.example.test", audience: "example" },
          },
        }
      : {}),
  });

const options = (enabled = true) => ({
  config: config(enabled),
  store: new MemoryAuthStore(),
  mailer: new MemoryMailer(),
  appBaseUrl: new URL(TEST_BASE_URL),
  nodeEnv: "test" as const,
  requestId: getRequestId,
});

describe("token profile startup (JWT-KEY-002)", () => {
  it("refuses to start with the profile on and no usable key", () => {
    expect(() => createAuth(options())).toThrow(TokenKeyError);
    expect(() =>
      createAuth({ ...options(), tokenSigningKey: JSON.stringify(testSigningJwk("EdDSA")) }),
    ).toThrow(TokenKeyError);
    const auth = createAuth({
      ...options(),
      tokenSigningKey: JSON.stringify(testSigningJwk("ES256")),
    });
    expect(auth.tokens?.keys.jwks().keys).toHaveLength(1);
  });

  it("needs no key while the profile is off", () => {
    expect(createAuth(options(false)).tokens).toBeUndefined();
  });
});
