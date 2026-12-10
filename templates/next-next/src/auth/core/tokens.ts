import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomBytes,
  sign,
  verify,
  type JsonWebKey,
  type KeyObject,
} from "node:crypto";
import type { TokenProfileConfig } from "../types.ts";
import type { Clock } from "./clock.ts";
import { randomToken } from "./crypto.ts";

/**
 * Token profile (specs/TOKEN_PROFILE.md): signing keys, JWT access tokens and refresh token values.
 * Uses only node:crypto, so the profile adds no dependency. The algorithm always comes from the
 * key, never from a token's header (JWT-VERIFY-001).
 */

export type TokenAlgorithm = TokenProfileConfig["algorithm"];

/** Largest access token the issuer will parse (JWT-VERIFY-001). */
export const MAX_ACCESS_TOKEN_BYTES = 8192;
export const REFRESH_TOKEN_PREFIX = "sart_";
export const ACCESS_TOKEN_TYPE = "at+jwt";

export interface PublicJwk extends JsonWebKey {
  kid: string;
  alg: TokenAlgorithm;
  use: "sig";
}

export interface SigningKey {
  kid: string;
  algorithm: TokenAlgorithm;
  privateKey: KeyObject;
  publicKey: KeyObject;
  publicJwk: PublicJwk;
}

/** A signing key that can't be used. The application must not start (JWT-KEY-002). */
export class TokenKeyError extends Error {
  override name = "TokenKeyError";
}

/** RFC 7638 members of a public JWK, in lexicographic order. */
const THUMBPRINT_MEMBERS: Readonly<Record<string, readonly string[]>> = {
  EC: ["crv", "kty", "x", "y"],
  OKP: ["crv", "kty", "x"],
  RSA: ["e", "kty", "n"],
};

/** RFC 7638 JWK thumbprint (SHA-256, base64url): the `kid` of a key (JWT-AT-002). */
export function jwkThumbprint(jwk: JsonWebKey): string {
  const members = THUMBPRINT_MEMBERS[String(jwk.kty)];
  if (!members) throw new TokenKeyError(`unsupported key type '${String(jwk.kty)}'`);
  const record = jwk as Record<string, unknown>;
  const canonical = `{${members.map((m) => `"${m}":${JSON.stringify(record[m])}`).join(",")}}`;
  return createHash("sha256").update(canonical, "utf8").digest("base64url");
}

/**
 * Parses and checks a private JWK for `algorithm` (JWT-KEY-002): it must parse, be private, match
 * the algorithm, and be at least P-256, Ed25519 or 2048-bit RSA.
 */
export function loadSigningKey(
  raw: string | JsonWebKey,
  algorithm: TokenAlgorithm,
  name = "SELFAUTH_TOKEN_SIGNING_KEY",
): SigningKey {
  let jwk: JsonWebKey;
  if (typeof raw === "string") {
    try {
      jwk = JSON.parse(raw) as JsonWebKey;
    } catch {
      throw new TokenKeyError(`${name} is not a JSON Web Key (JWT-KEY-002)`);
    }
  } else {
    jwk = raw;
  }
  if (!jwk || typeof jwk !== "object" || Array.isArray(jwk) || typeof jwk.kty !== "string") {
    throw new TokenKeyError(`${name} is not a JSON Web Key (JWT-KEY-002)`);
  }
  if (typeof jwk.d !== "string") {
    throw new TokenKeyError(`${name} is not a private key (JWT-KEY-002)`);
  }
  let privateKey: KeyObject;
  try {
    privateKey = createPrivateKey({ key: jwk, format: "jwk" });
  } catch {
    throw new TokenKeyError(`${name} can't be parsed as a private key (JWT-KEY-002)`);
  }
  const details = privateKey.asymmetricKeyDetails ?? {};
  const mismatch = (expected: string) =>
    new TokenKeyError(`${name} must be ${expected} for ${algorithm} (JWT-KEY-002)`);
  if (algorithm === "ES256") {
    if (privateKey.asymmetricKeyType !== "ec" || details.namedCurve !== "prime256v1")
      throw mismatch("an EC key on curve P-256");
  } else if (algorithm === "EdDSA") {
    if (privateKey.asymmetricKeyType !== "ed25519") throw mismatch("an Ed25519 key");
  } else if (privateKey.asymmetricKeyType !== "rsa" || (details.modulusLength ?? 0) < 2048) {
    throw mismatch("an RSA key of at least 2048 bits");
  }

  const publicKey = createPublicKey(privateKey);
  const exported = publicKey.export({ format: "jwk" });
  const kid = jwkThumbprint(exported);
  // Only public members are published (JWT-KEY-004).
  const members = THUMBPRINT_MEMBERS[String(exported.kty)] ?? [];
  const publicMembers = Object.fromEntries(
    members.map((m) => [m, (exported as Record<string, unknown>)[m]]),
  );
  return {
    kid,
    algorithm,
    privateKey,
    publicKey,
    publicJwk: { ...publicMembers, kid, alg: algorithm, use: "sig" } as PublicJwk,
  };
}

/** The current signing key and the optional previous key (JWT-KEY-003). */
export class TokenKeyRing {
  private currentKey: SigningKey;
  private previousKey: SigningKey | undefined;

  constructor(current: SigningKey, previous?: SigningKey) {
    this.currentKey = current;
    this.previousKey = previous;
  }

  /** Installs new keys without a restart (used by tests and conformance drivers). */
  replace(current: SigningKey, previous?: SigningKey): void {
    this.currentKey = current;
    this.previousKey = previous;
  }

  get current(): SigningKey {
    return this.currentKey;
  }

  get previous(): SigningKey | undefined {
    return this.previousKey;
  }

  find(kid: unknown): SigningKey | undefined {
    if (typeof kid !== "string") return undefined;
    if (kid === this.currentKey.kid) return this.currentKey;
    if (kid === this.previousKey?.kid) return this.previousKey;
    return undefined;
  }

  /** JWKS document (JWT-KEY-004). */
  jwks(): { keys: PublicJwk[] } {
    const keys = [this.currentKey.publicJwk];
    if (this.previousKey && this.previousKey.kid !== this.currentKey.kid)
      keys.push(this.previousKey.publicJwk);
    return { keys };
  }
}

/**
 * Builds the key ring from the two environment values (JWT-KEY-001/002/003). Throws TokenKeyError
 * when the current key is missing or unusable, so the application refuses to start.
 */
export function loadKeyRing(
  algorithm: TokenAlgorithm,
  current: string | undefined,
  previous: string | undefined,
): TokenKeyRing {
  if (!current) {
    throw new TokenKeyError(
      "SELFAUTH_TOKEN_SIGNING_KEY is required when authentication.tokens.enabled is true (JWT-KEY-002)",
    );
  }
  return new TokenKeyRing(
    loadSigningKey(current, algorithm),
    previous
      ? loadSigningKey(previous, algorithm, "SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS")
      : undefined,
  );
}

export interface AccessTokenClaims {
  iss: string;
  aud: string;
  sub: string;
  sid: string;
  iat: number;
  exp: number;
  jti: string;
  email?: string;
  roles?: string[];
  permissions?: string[];
}

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const HEADER_MEMBERS = new Set(["alg", "kid", "typ"]);

function signBytes(key: SigningKey, data: Buffer): Buffer {
  if (key.algorithm === "EdDSA") return sign(null, data, key.privateKey);
  if (key.algorithm === "ES256")
    return sign("sha256", data, { key: key.privateKey, dsaEncoding: "ieee-p1363" });
  return sign("sha256", data, key.privateKey);
}

function verifyBytes(key: SigningKey, data: Buffer, signature: Buffer): boolean {
  try {
    if (key.algorithm === "EdDSA") return verify(null, data, key.publicKey, signature);
    if (key.algorithm === "ES256")
      return verify("sha256", data, { key: key.publicKey, dsaEncoding: "ieee-p1363" }, signature);
    return verify("sha256", data, key.publicKey, signature);
  } catch {
    return false;
  }
}

function parseSegment(segment: string): Record<string, unknown> | null {
  if (!BASE64URL.test(segment)) return null;
  try {
    const value: unknown = JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Issues and verifies access tokens (TOKEN_PROFILE §4, §5.1). */
export class AccessTokens {
  readonly keys: TokenKeyRing;
  private readonly cfg: TokenProfileConfig;
  private readonly clock: Clock;
  private readonly issuer: string;
  private readonly audience: string;

  constructor(keys: TokenKeyRing, cfg: TokenProfileConfig, clock: Clock) {
    if (!cfg.issuer || !cfg.audience) {
      throw new TokenKeyError(
        "authentication.tokens.issuer and audience are required (JWT-AT-003)",
      );
    }
    if (keys.current.algorithm !== cfg.algorithm) {
      throw new TokenKeyError(
        `the signing key is for ${keys.current.algorithm}, but authentication.tokens.algorithm is ${cfg.algorithm} (JWT-KEY-002)`,
      );
    }
    this.keys = keys;
    this.cfg = cfg;
    this.clock = clock;
    this.issuer = cfg.issuer;
    this.audience = cfg.audience;
  }

  get ttlSeconds(): number {
    return this.cfg.accessTokenTtlSeconds;
  }

  get claimsConfig(): TokenProfileConfig["claims"] {
    return this.cfg.claims;
  }

  /** Signs a new access token with the current key (JWT-AT-001…004, JWT-KEY-003). */
  issue(fields: {
    sub: string;
    sid: string;
    email?: string | undefined;
    roles?: string[] | undefined;
    permissions?: string[] | undefined;
  }): string {
    const key = this.keys.current;
    const iat = Math.floor(this.clock.now().getTime() / 1000);
    const claims: AccessTokenClaims = {
      iss: this.issuer,
      aud: this.audience,
      sub: fields.sub,
      sid: fields.sid,
      iat,
      exp: iat + this.cfg.accessTokenTtlSeconds,
      jti: randomBytes(16).toString("base64url"),
      ...(fields.email !== undefined ? { email: fields.email } : {}),
      ...(fields.roles !== undefined ? { roles: fields.roles } : {}),
      ...(fields.permissions !== undefined ? { permissions: fields.permissions } : {}),
    };
    const input = `${b64({ alg: key.algorithm, kid: key.kid, typ: ACCESS_TOKEN_TYPE })}.${b64(claims)}`;
    return `${input}.${signBytes(key, Buffer.from(input, "ascii")).toString("base64url")}`;
  }

  /**
   * Checks an access token in the order of JWT-VERIFY-001 and stops at the first failure. Returns
   * the claims, or null for every kind of failure. The caller still checks the session
   * (JWT-VERIFY-003).
   */
  verify(token: string): AccessTokenClaims | null {
    if (Buffer.byteLength(token, "utf8") > MAX_ACCESS_TOKEN_BYTES) return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [headerPart = "", payloadPart = "", signaturePart = ""] = parts;
    const header = parseSegment(headerPart);
    const payload = parseSegment(payloadPart);
    if (!header || !payload || !BASE64URL.test(signaturePart)) return null;
    // No embedded or remote keys, no `crit`, nothing but alg, kid and typ (JWT-VERIFY-002).
    if (Object.keys(header).some((member) => !HEADER_MEMBERS.has(member))) return null;
    if (header["typ"] !== ACCESS_TOKEN_TYPE) return null;
    const key = this.keys.find(header["kid"]);
    if (!key) return null;
    // The key decides the algorithm; `none` and HS* never match (JWT-VERIFY-001/002).
    if (header["alg"] !== key.algorithm) return null;
    const signature = Buffer.from(signaturePart, "base64url");
    if (!verifyBytes(key, Buffer.from(`${headerPart}.${payloadPart}`, "ascii"), signature))
      return null;

    const aud = payload["aud"];
    const audienceOk = Array.isArray(aud) ? aud.includes(this.audience) : aud === this.audience;
    if (payload["iss"] !== this.issuer || !audienceOk) return null;
    const { exp, iat } = payload;
    if (typeof exp !== "number" || typeof iat !== "number") return null;
    const now = this.clock.now().getTime() / 1000;
    const skew = this.cfg.clockSkewSeconds;
    if (now >= exp + skew || iat > now + skew) return null;
    for (const claim of ["sub", "sid", "jti"] as const)
      if (typeof payload[claim] !== "string" || payload[claim] === "") return null;
    return payload as unknown as AccessTokenClaims;
  }
}

/** A new refresh token value: `sart_` plus 256 random bits (JWT-REFRESH-001). */
export function newRefreshToken(): string {
  return `${REFRESH_TOKEN_PREFIX}${randomToken()}`;
}

/**
 * Reads `Authorization: Bearer <token>` (RFC 6750 §2.1). Returns undefined without the header and
 * an empty string for any other scheme or a malformed value, which then fails verification.
 */
export function bearerToken(header: string | undefined): string | undefined {
  if (header === undefined) return undefined;
  const match = /^Bearer +([A-Za-z0-9._~+/-]+=*) *$/i.exec(header);
  return match?.[1] ?? "";
}
