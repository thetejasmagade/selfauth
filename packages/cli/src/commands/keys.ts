import {
  generateSigningKey,
  SIGNING_KEY_VAR,
  TOKEN_ALGORITHMS,
  type TokenAlgorithm,
} from "../keys.js";
import { say } from "./output.js";

/**
 * `selfauth keys generate`: prints a new private signing key as a `.env` line, with its public key
 * in a comment above it. Every line is valid in a .env file, so `>> .env` works. Nothing is
 * written to disk.
 */
export function keysGenerate(opts: { algorithm?: string } = {}): number {
  const algorithm = opts.algorithm ?? "ES256";
  if (!(TOKEN_ALGORITHMS as readonly string[]).includes(algorithm)) {
    // On stderr, so `>> .env` never appends an error message.
    process.stderr.write(
      `Unsupported algorithm '${algorithm}'. Supported: ${TOKEN_ALGORITHMS.join(", ")}.\n`,
    );
    return 1;
  }
  const key = generateSigningKey(algorithm as TokenAlgorithm);
  say(
    [
      `# Token signing key for ${algorithm} (authentication.tokens.algorithm), kid ${key.kid}.`,
      "# A secret: keep it in .env or your secret store, never in git. Public key (served at",
      `# /auth/.well-known/jwks.json): ${JSON.stringify(key.publicJwk)}`,
      // A JWK has no single quote, so single quotes keep it one value in .env and in a shell.
      `${SIGNING_KEY_VAR}='${key.privateJwk}'`,
    ].join("\n"),
  );
  return 0;
}
