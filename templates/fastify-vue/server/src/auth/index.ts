/**
 * SelfAuth reference implementation for Fastify (Phase 10).
 *
 * This directory is application-owned code: it is what the SelfAuth generator
 * will write into a project. It has no runtime dependency on SelfAuth packages
 * (only `import type` from @selfauth/spec).
 */
import type { SelfAuthConfig } from "./types.ts";
import type { FastifyRequest } from "fastify";
import { PolicyRegistry, roleDefinitions } from "./core/authorization.ts";
import { systemClock, type Clock } from "./core/clock.ts";
import type { Mailer } from "./core/mailer.ts";
import { PasswordHasher } from "./core/password.ts";
import { MemoryRateLimitStore, RateLimiter, type RateLimitStore } from "./core/rate-limit.ts";
import { AuthService } from "./core/service.ts";
import type { AuthStore } from "./core/store.ts";
import { AccessTokens, loadKeyRing, type TokenKeyRing } from "./core/tokens.ts";
import { createFastifyAuth, type FastifyAuth } from "./fastify/index.ts";

export interface CreateAuthOptions {
  config: SelfAuthConfig;
  store: AuthStore;
  mailer: Mailer;
  appBaseUrl: URL;
  nodeEnv: "development" | "test" | "production";
  requestId: (req: FastifyRequest) => string;
  clock?: Clock;
  rateLimitStore?: RateLimitStore;
  csrfSecret?: Buffer;
  csrfSecretPrevious?: Buffer;
  /** Token profile: SELFAUTH_TOKEN_SIGNING_KEY, a private JWK (JWT-KEY-001). */
  tokenSigningKey?: string | undefined;
  /** Token profile: SELFAUTH_TOKEN_SIGNING_KEY_PREVIOUS, accepted for verification only. */
  tokenSigningKeyPrevious?: string | undefined;
  /** Token profile: ready keys instead of the two values above (tests and drivers). */
  tokenKeys?: TokenKeyRing;
}

export interface Auth extends FastifyAuth {
  service: AuthService;
  policies: PolicyRegistry;
  hasher: PasswordHasher;
  /** Set when the token profile is enabled. */
  tokens: AccessTokens | undefined;
}

/** Stores this adapter implements; the configuration schema also allows others (e.g. MongoDB). */
const SUPPORTED_DATABASES: readonly string[] = [
  "postgresql",
  "mysql",
  "sqlite",
  "mongodb",
  "memory",
];

export function createAuth(options: CreateAuthOptions): Auth {
  const { config, nodeEnv } = options;
  // CONF-FILE-004: the schema describes every adapter; this one implements only some of it.
  if (!SUPPORTED_DATABASES.includes(config.adapter.database)) {
    throw new Error(
      `The Fastify adapter does not support database '${config.adapter.database}' ` +
        `(supported: ${SUPPORTED_DATABASES.join(", ")}; CONF-FILE-004)`,
    );
  }
  // SEC-COOKIE-003: insecure cookies only outside production.
  if (nodeEnv === "production" && !config.authentication.sessions.cookie.secure) {
    throw new Error("authentication.sessions.cookie.secure must be true in production");
  }
  if (nodeEnv === "production" && options.appBaseUrl.protocol !== "https:") {
    throw new Error("The application base URL must use https in production (SEC-HTTP-002)");
  }
  const clock = options.clock ?? systemClock;
  const hasher = new PasswordHasher(config.authentication.password.hashing);
  const limiter = new RateLimiter(options.rateLimitStore ?? new MemoryRateLimitStore(), clock);
  // The token profile refuses to start without a usable signing key (JWT-KEY-002).
  const tokenConfig = config.authentication.tokens;
  const tokens = tokenConfig?.enabled
    ? new AccessTokens(
        options.tokenKeys ??
          loadKeyRing(
            tokenConfig.algorithm,
            options.tokenSigningKey,
            options.tokenSigningKeyPrevious,
          ),
        tokenConfig,
        clock,
      )
    : undefined;
  const service = new AuthService({
    config,
    store: options.store,
    mailer: options.mailer,
    clock,
    hasher,
    limiter,
    appBaseUrl: options.appBaseUrl,
    tokens,
  });
  const policies = new PolicyRegistry();
  const fastify = createFastifyAuth({
    config,
    service,
    policies,
    appBaseUrl: options.appBaseUrl,
    clock,
    csrfSecret: options.csrfSecret,
    csrfSecretPrevious: options.csrfSecretPrevious,
    requestId: options.requestId,
  });
  return { ...fastify, service, policies, hasher, tokens };
}

/**
 * Writes configured roles and permissions to storage (AUTHZ-RBAC-005). Run it
 * as an explicit seed/migration step; with the in-memory store the playground
 * runs it at startup because memory does not persist.
 */
export async function syncRoles(store: AuthStore, config: SelfAuthConfig): Promise<void> {
  await store.syncRoles(roleDefinitions(config));
}

export { ownershipPolicy, ownerFilter, type Resource, type Subject } from "./core/authorization.ts";
export { ManualClock, systemClock, type Clock } from "./core/clock.ts";
export { DevConsoleMailer, MemoryMailer, type Mailer } from "./core/mailer.ts";
export { MemoryAuthStore } from "./stores/memory.ts";
