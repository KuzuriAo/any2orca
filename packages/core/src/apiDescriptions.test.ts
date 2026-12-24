// SPDX-License-Identifier: MIT
// Every export has a description in its doc comment, which is what docs.any2orca.com and an editor show for it. The
// API reports in etc/, which `npm run api` keeps in step with the code, mark each export without one.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const etc = join(dirname(fileURLToPath(import.meta.url)), "..", "etc");

describe("the public API", () => {
  it("describes every export", () => {
    const reports = readdirSync(etc).filter((f) => f.endsWith(".api.md"));
    expect(reports).toHaveLength(3); // any2orca, any2orca/node, any2orca/worker
    const undescribed = reports.flatMap((file) => {
      const lines = readFileSync(join(etc, file), "utf-8").split(/\r?\n/);
      return lines.flatMap((line, i) => (line === "// @public (undocumented)" ? [`${file}: ${lines.slice(i + 1).find((l) => !l.startsWith("//"))}`] : []));
    });
    expect(undescribed).toEqual([]);
  });
});
