import { fileURLToPath } from "node:url";
import { appliesTo, loadAdapterRecord, loadCases, runCase } from "@selfauth/conformance";
import { describe, it } from "vitest";
import { TEST_DATABASE_URL } from "../postgres.ts";
import { playgroundDriver } from "./driver.ts";

/**
 * Runs every language-neutral conformance case (conformance/cases/*.json)
 * against the Express reference implementation, once per store.
 */
// Cases for optional capabilities (specs/CONFORMANCE.md) run once the adapter record claims them.
const record = await loadAdapterRecord(
  fileURLToPath(new URL("../../../../conformance/adapters/express.json", import.meta.url)),
);
const cases = (await loadCases()).filter((c) => appliesTo(c, record.capabilities));

describe.concurrent("SelfAuth conformance — Express + in-memory store", () => {
  const driver = playgroundDriver("memory");
  for (const c of cases) {
    it(`${c.id} [${c.level}] ${c.title}`, () => runCase(c, driver), 30_000);
  }
});

describe
  .runIf(TEST_DATABASE_URL)
  .concurrent("SelfAuth conformance — Express + PostgreSQL (Prisma)", () => {
    const driver = playgroundDriver("postgres");
    for (const c of cases) {
      it(`${c.id} [${c.level}] ${c.title}`, () => runCase(c, driver), 30_000);
    }
  });
