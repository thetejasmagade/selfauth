import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type JsonWebKey,
  type KeyObject,
} from "node:crypto";

/** The signing algorithms of the token profile (JWT-AT-001). */
export const TOKEN_ALGORITHMS = ["ES256", "EdDSA", "RS256"] as const;
export type TokenAlgorithm = (typeof TOKEN_ALGORITHMS)[number];

export const SIGNING_KEY_VAR = "SELFAUTH_TOKEN_SIGNING_KEY";
export const PREVIOUS_KEY_VAR = "SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS";

/** RFC 7638 members of a public JWK, in lexicographic order. */
const THUMBPRINT_MEMBERS: Readonly<Record<string, readonly string[]>> = {
  EC: ["crv", "kty", "x", "y"],
  OKP: ["crv", "kty", "x"],
  RSA: ["e", "kty", "n"],
};

/** RFC 7638 JWK thumbprint (SHA-256, base64url): the `kid` the servers give a key (JWT-AT-002). */
export function jwkThumbprint(jwk: JsonWebKey): string {
  const members = THUMBPRINT_MEMBERS[String(jwk.kty)] ?? [];
  const record = jwk as Record<string, unknown>;
  const canonical = `{${members.map((m) => `"${m}":${JSON.stringify(record[m])}`).join(",")}}`;
  return createHash("sha256").update(canonical, "utf8").digest("base64url");
}

export interface CheckedKey {
  kid: string;
  /** The public members only, as the server publishes them at /.well-known/jwks.json. */
  publicJwk: Record<string, unknown>;
}

function publicJwk(publicKey: KeyObject, algorithm: TokenAlgorithm): CheckedKey {
  const exported = publicKey.export({ format: "jwk" });
  const kid = jwkThumbprint(exported);
  const members = THUMBPRINT_MEMBERS[String(exported.kty)] ?? [];
  const record = exported as Record<string, unknown>;
  return {
    kid,
    publicJwk: {
      ...Object.fromEntries(members.map((m) => [m, record[m]])),
      kid,
      alg: algorithm,
      use: "sig",
    },
  };
}

/**
 * The problem with a signing key the servers would refuse at start-up (JWT-KEY-002), or null:
 * the same checks as the generated code, with the same messages.
 */
export function signingKeyProblem(
  raw: string,
  algorithm: TokenAlgorithm,
  name = SIGNING_KEY_VAR,
): string | null {
  return checkSigningKey(raw, algorithm, name).problem;
}

/** Checks a private JWK as the generated servers do; returns its public key or the problem. */
export function checkSigningKey(
  raw: string,
  algorithm: TokenAlgorithm,
  name = SIGNING_KEY_VAR,
): { problem: string; key?: undefined } | { problem: null; key: CheckedKey } {
  const fail = (message: string) => ({ problem: `${name} ${message} (JWT-KEY-002)` });
  let jwk: unknown;
  try {
    jwk = JSON.parse(raw);
  } catch {
    return fail("is not a JSON Web Key");
  }
  if (!jwk || typeof jwk !== "object" || Array.isArray(jwk)) return fail("is not a JSON Web Key");
  const record = jwk as Record<string, unknown>;
  if (typeof record["kty"] !== "string") return fail("is not a JSON Web Key");
  if (typeof record["d"] !== "string") return fail("is not a private key");
  let privateKey: KeyObject;
  try {
    privateKey = createPrivateKey({ key: jwk as JsonWebKey, format: "jwk" });
  } catch {
    return fail("can't be parsed as a private key");
  }
  const details = privateKey.asymmetricKeyDetails ?? {};
  if (algorithm === "ES256") {
    if (privateKey.asymmetricKeyType !== "ec" || details.namedCurve !== "prime256v1")
      return fail(`must be an EC key on curve P-256 for ${algorithm}`);
  } else if (algorithm === "EdDSA") {
    if (privateKey.asymmetricKeyType !== "ed25519")
      return fail(`must be an Ed25519 key for ${algorithm}`);
  } else if (privateKey.asymmetricKeyType !== "rsa" || (details.modulusLength ?? 0) < 2048) {
    return fail(`must be an RSA key of at least 2048 bits for ${algorithm}`);
  }
  return { problem: null, key: publicJwk(createPublicKey(privateKey), algorithm) };
}

export interface GeneratedKey extends CheckedKey {
  algorithm: TokenAlgorithm;
  /** The private JWK, compact JSON: the value of SELFAUTH_TOKEN_SIGNING_KEY. */
  privateJwk: string;
}

/**
 * A new signing key for `algorithm` from the platform's CSPRNG (node:crypto): P-256 for ES256,
 * Ed25519 for EdDSA, 3072-bit RSA for RS256 (JWT-KEY-001).
 */
export function generateSigningKey(algorithm: TokenAlgorithm = "ES256"): GeneratedKey {
  const { privateKey, publicKey } =
    algorithm === "ES256"
      ? generateKeyPairSync("ec", { namedCurve: "P-256" })
      : algorithm === "EdDSA"
        ? generateKeyPairSync("ed25519")
        : generateKeyPairSync("rsa", { modulusLength: 3072 });
  return {
    algorithm,
    privateJwk: JSON.stringify(privateKey.export({ format: "jwk" })),
    ...publicJwk(publicKey, algorithm),
  };
}
