import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy, visitorAddress } from "../src/proxy.ts";

describe("visitorAddress", () => {
  it("takes the entry the nearest trusted proxy appended, never one the visitor wrote", () => {
    expect(visitorAddress("203.0.113.9", 1)).toBe("203.0.113.9");
    expect(visitorAddress("10.0.0.1, 203.0.113.9", 1)).toBe("203.0.113.9");
    expect(visitorAddress("198.51.100.1, 203.0.113.9", 2)).toBe("198.51.100.1");
    expect(visitorAddress("203.0.113.9", 3)).toBe("203.0.113.9");
  });
  it("drops the header when nothing is trusted or the value is not an address", () => {
    expect(visitorAddress("203.0.113.9", 0)).toBeNull();
    expect(visitorAddress("not-an-address", 1)).toBeNull();
    expect(visitorAddress(null, 1)).toBeNull();
    expect(visitorAddress("2001:db8::1", 1)).toBe("2001:db8::1");
  });
});

describe("the token profile (JWT-CSRF-001)", () => {
  it("forwards an Authorization header to the backend untouched", () => {
    const res = proxy(
      new NextRequest("http://web.test/api/notes", {
        headers: { authorization: "Bearer abc.def.ghi" },
      }),
    );
    expect(res.headers.get("x-middleware-rewrite")).toBe("http://localhost:3000/api/notes");
    expect(res.headers.get("x-middleware-request-authorization")).toBe("Bearer abc.def.ghi");
  });

  it("never calls the token routes: this frontend signs in with the session cookie", () => {
    // Plain paths: no `new URL(…, import.meta.url)`, which bundlers rewrite.
    const src = join(dirname(fileURLToPath(import.meta.url)), "../src");
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? files(path) : [path];
      });
    const sources = files(src).filter((f) => /\.(ts|tsx)$/.test(f));
    expect(sources.length).toBeGreaterThan(5);
    for (const file of sources) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/\/token\b|jwks|Bearer /);
    }
  });
});
