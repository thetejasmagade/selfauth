import { generateKeyPairSync, type KeyObject } from "node:crypto";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { keysGenerate } from "../src/commands/keys.js";
import {
  applyPlan,
  checkSigningKey,
  diagnose,
  generateSigningKey,
  planAdd,
  planInit,
  TOKEN_ALGORITHMS,
  tokenFindings,
  type InitAnswers,
} from "../src/index.js";

// The reference implementation's key loader: what every generated server runs at start-up.
// Imported at run time, so the CLI's typecheck stays inside the package.
const reference = (await import(
  new URL("../../../apps/playground/src/auth/core/tokens.ts", import.meta.url).href
)) as {
  loadSigningKey: (raw: string, algorithm: string) => { kid: string; publicJwk: unknown };
};
const loadSigningKey = reference.loadSigningKey;

/**
 * The token profile in the CLI (JWT PR 6): `init --tokens` / `add --tokens` write the
 * configuration and the environment placeholders, `selfauth keys generate` prints a signing key,
 * and `doctor` flags a key the servers would refuse.
 */
const answers = (extra: Partial<InitAnswers> = {}): InitAnswers => ({
  name: "demo",
  database: "memory",
  frontend: "none",
  permissions: [],
  appBaseUrl: "http://localhost:5173",
  ...extra,
});
const file = (files: { path: string; content: string }[], path: string) => {
  const found = files.find((f) => f.path === path);
  if (!found) throw new Error(`no ${path} in the plan`);
  return found.content;
};
const jwk = (kind: "ec" | "ed25519" | "rsa", options: object = {}) =>
  JSON.stringify(
    (generateKeyPairSync as (t: string, o: object) => { privateKey: KeyObject })(
      kind,
      options,
    ).privateKey.export({ format: "jwk" }),
  );

describe("selfauth keys generate", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(TOKEN_ALGORITHMS)("makes a %s key the servers accept, with the same kid", (alg) => {
    const key = generateSigningKey(alg);
    const loaded = loadSigningKey(key.privateJwk, alg);
    expect(loaded.kid).toBe(key.kid);
    expect(loaded.publicJwk).toEqual(key.publicJwk);
    expect(key.publicJwk).not.toHaveProperty("d");
    expect(checkSigningKey(key.privateJwk, alg).problem).toBeNull();
  });

  it("prints valid .env lines: the public key in a comment, the private key in single quotes", () => {
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void lines.push(a.join(" ")));
    expect(keysGenerate({ algorithm: "EdDSA" })).toBe(0);
    const out = lines.join("\n").split("\n");
    expect(out.slice(0, -1).every((l) => l.startsWith("# "))).toBe(true);
    const last = out.at(-1)!;
    expect(last).toMatch(/^SELFAUTH_TOKEN_SIGNING_KEY='\{.*\}'$/);
    const value = last.slice("SELFAUTH_TOKEN_SIGNING_KEY='".length, -1);
    expect(loadSigningKey(value, "EdDSA").kid).toBe(JSON.parse(out[2]!.split(": ")[1]!).kid);
  });

  it("refuses an unknown algorithm on stderr, so `>> .env` appends nothing", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    expect(keysGenerate({ algorithm: "HS256" })).toBe(1);
    expect(log).not.toHaveBeenCalled();
    expect(String(err.mock.calls[0]?.[0])).toContain("Unsupported algorithm 'HS256'");
  });

  it("checks keys exactly as the servers do, with the same messages", async () => {
    const rsa1024 = await readFile(
      new URL(
        "../../../apps/playground-gin/internal/auth/testdata/rsa-1024.jwk.json",
        import.meta.url,
      ),
      "utf8",
    );
    const ec = JSON.parse(jwk("ec", { namedCurve: "P-256" })) as Record<string, string>;
    const publicEc: Record<string, string | undefined> = { ...ec, d: undefined };
    const cases: [string, "ES256" | "EdDSA" | "RS256"][] = [
      ["not json", "ES256"],
      ["[]", "ES256"],
      [JSON.stringify(publicEc), "ES256"],
      [JSON.stringify({ ...ec, x: "AAAA" }), "ES256"],
      [jwk("ec", { namedCurve: "P-384" }), "ES256"],
      [jwk("ec", { namedCurve: "P-256" }), "EdDSA"],
      [rsa1024, "RS256"],
      [jwk("ed25519"), "RS256"],
    ];
    for (const [raw, alg] of cases) {
      const problem = checkSigningKey(raw, alg).problem;
      expect(problem, raw).toBeTruthy();
      expect(() => loadSigningKey(raw, alg)).toThrow(problem!);
    }
  });
});

describe("doctor: the token profile", () => {
  const tokens = { algorithm: "ES256" as const, issuer: "http://localhost:3000" };

  it("flags a missing key, a key for another algorithm and a previous key equal to the current", () => {
    expect(tokenFindings(tokens, {}, {}).errors[0]).toMatch(
      /SELFAUTH_TOKEN_SIGNING_KEY is not set .*keys generate/,
    );
    const ed = generateSigningKey("EdDSA").privateJwk;
    expect(tokenFindings(tokens, { SELFAUTH_TOKEN_SIGNING_KEY: ed }, {}).errors).toEqual([
      "SELFAUTH_TOKEN_SIGNING_KEY must be an EC key on curve P-256 for ES256 (JWT-KEY-002)",
    ]);
    const key = generateSigningKey("ES256").privateJwk;
    const same = tokenFindings(
      tokens,
      { SELFAUTH_TOKEN_SIGNING_KEY: key, SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS: key },
      {},
    );
    expect(same.errors).toEqual([expect.stringMatching(/PREVIOUS is the same key/)]);
    const rotated = tokenFindings(
      tokens,
      {
        SELFAUTH_TOKEN_SIGNING_KEY: key,
        SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS: generateSigningKey("ES256").privateJwk,
      },
      {},
    );
    expect(rotated.errors).toEqual([]);
  });

  it("the real environment wins over .env, as for the servers", () => {
    const key = generateSigningKey("ES256").privateJwk;
    const findings = tokenFindings(
      tokens,
      { SELFAUTH_TOKEN_SIGNING_KEY: "broken" },
      { SELFAUTH_TOKEN_SIGNING_KEY: key },
    );
    expect(findings.errors).toEqual([]);
  });

  it("an http:// issuer is a note in development and an error in production", () => {
    const key = { SELFAUTH_TOKEN_SIGNING_KEY: generateSigningKey("ES256").privateJwk };
    expect(tokenFindings(tokens, key, {}).notes[0]).toMatch(/https:\/\/ address in production/);
    expect(tokenFindings(tokens, key, { NODE_ENV: "production" }).errors[0]).toMatch(
      /issuer is http:\/\/localhost:3000/,
    );
    expect(tokenFindings(tokens, { ...key, APP_ENV: "production" }, {}).errors).toHaveLength(1);
    const https = { ...tokens, issuer: "https://api.example.com" };
    expect(tokenFindings(https, key, { NODE_ENV: "production" })).toEqual({
      errors: [],
      notes: [],
    });
  });

  it("diagnose reads the key from .env, quotes and all", async () => {
    const dir = await mkdtemp(join(tmpdir(), "selfauth-tokens-"));
    await applyPlan(dir, await planInit(answers({ backend: "flask", tokens: true })));
    await writeFile(join(dir, ".gitignore"), ".env\n");
    const before = await diagnose(dir);
    expect(before.errors.join("\n")).toContain("SELFAUTH_TOKEN_SIGNING_KEY is not set");
    const example = await readFile(join(dir, ".env.example"), "utf8");
    const key = generateSigningKey("ES256").privateJwk;
    await writeFile(join(dir, ".env"), `${example}SELFAUTH_TOKEN_SIGNING_KEY='${key}'\n`);
    const after = await diagnose(dir);
    expect(after.errors.join("\n")).not.toMatch(/SIGNING_KEY/);
  });
});

describe("init --tokens and add --tokens", () => {
  const cases: [string, Partial<InitAnswers>, string, string][] = [
    ["express", { backend: "express" }, "src/config/selfauth.config.ts", ".env.example"],
    ["fastify", { backend: "fastify" }, "src/config/selfauth.config.ts", ".env.example"],
    ["next", { backend: "next" }, "src/config/selfauth.config.ts", ".env.example"],
    ["gin", { backend: "gin" }, "selfauth.config.json", ".env.example"],
    ["flask", { backend: "flask" }, "selfauth.config.json", ".env.example"],
    [
      "gin + react",
      { backend: "gin", frontend: "react" },
      "server/selfauth.config.json",
      "server/.env.example",
    ],
    [
      "fastify + vue",
      { backend: "fastify", frontend: "vue" },
      "server/src/config/selfauth.config.ts",
      "server/.env.example",
    ],
  ];

  it.each(cases)(
    "%s: the profile in the config, the key placeholder in .env.example",
    async (_n, extra, config, env) => {
      const on = await planInit(answers({ ...extra, tokens: true }));
      expect(file(on, config)).toMatch(
        /"tokens": \{\s*"enabled": true,\s*"algorithm": "ES256",\s*"issuer": "http:\/\/localhost:3000",\s*"audience": "demo"/,
      );
      const example = file(on, env);
      expect(example).toContain("# SELFAUTH_TOKEN_SIGNING_KEY='");
      expect(example).toContain("# SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS=");
      // A placeholder only: no variable is set, so copying the example never sets a key.
      expect(example).not.toMatch(/^SELFAUTH_TOKEN/m);

      const off = await planInit(answers(extra));
      expect(file(off, config)).not.toContain('"tokens"');
      expect(file(off, env)).not.toContain("SELFAUTH_TOKEN_SIGNING_KEY");
    },
  );

  it("add --tokens writes the profile into the added configuration", async () => {
    const files = await planAdd(answers({ backend: "express", tokens: true }));
    expect(file(files, "src/selfauth/config/selfauth.config.ts")).toContain('"enabled": true');
  });
});
