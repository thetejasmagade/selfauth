import { loadCasesFor, runCase } from "@selfauth/conformance";
import { describe, it } from "vitest";
import { TEST_DATABASE_URL } from "../postgres.ts";
import { playgroundDriver } from "./driver.ts";

/**
 * Runs every language-neutral conformance case (conformance/cases/*.json)
 * against the Next.js reference implementation, once per store.
 */
// Cases for optional capabilities (specs/CONFORMANCE.md) run once the adapter record claims them.
const cases = await loadCasesFor("next");

describe.concurrent("SelfAuth conformance — Next.js + in-memory store", () => {
  const driver = playgroundDriver("memory");
  for (const c of cases) {
    it(`${c.id} [${c.level}] ${c.title}`, () => runCase(c, driver), 30_000);
  }
});

describe
  .runIf(TEST_DATABASE_URL)
  .concurrent("SelfAuth conformance — Next.js + PostgreSQL (Prisma)", () => {
    const driver = playgroundDriver("postgres");
    for (const c of cases) {
      it(`${c.id} [${c.level}] ${c.title}`, () => runCase(c, driver), 30_000);
    }
  });
