// SPDX-License-Identifier: MIT
// packages/core/llms.txt is served at docs.any2orca.com/llms.txt: every guide it links to must exist in the repository.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const text = readFileSync(join(root, "packages", "core", "llms.txt"), "utf-8");

describe("the docs site's llms.txt", () => {
  it("links to repository files that exist, and to the sites' own addresses", (ctx) => {
    if (!existsSync(join(root, "docs"))) ctx.skip(); // not a full checkout
    const repoLinks = [...text.matchAll(/https:\/\/github\.com\/KuzuriAo\/any2orca\/(?:blob|tree)\/main\/([A-Za-z0-9._\/-]+)/g)].map((m) => m[1]!);
    expect(repoLinks.length).toBeGreaterThan(4);
    for (const path of repoLinks) expect(existsSync(join(root, path)), path).toBe(true);
    expect(text).toContain("https://docs.any2orca.com/");
    expect(text).toContain("https://any2orca.com/llms.txt");
  });

  it("is plain and neutral: a heading, a summary, no first person, no marketing", () => {
    expect(text.startsWith("# any2orca")).toBe(true);
    expect(text).toMatch(/^> /m);
    expect(text).not.toMatch(/\b(we|our|I)\b/);
  });
});
