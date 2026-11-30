// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { strFromU8, unzipSync } from "fflate";

const run = promisify(execFile);
const script = fileURLToPath(new URL("./compare.mjs", import.meta.url));
const fixture = (name) => fileURLToPath(new URL(`../../packages/core/src/test-fixtures/sources/${name}`, import.meta.url));
const compare = (...args) =>
  run(process.execPath, [script, ...args]).then(
    (r) => ({ code: 0, stdout: r.stdout, stderr: r.stderr }),
    (e) => ({ code: e.code, stdout: e.stdout, stderr: e.stderr }),
  );

test("a project saved again in OrcaSlicer: the default notes what it replaced, and keeping the file's settings brings them back", async () => {
  const result = await compare(fixture("orcaslicer-2.5.3-reset.3mf"));
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Saved again with the creator's print settings unmarked: yes\n/);
  assert.match(result.stdout, /This project was saved again in a second slicer that doesn't mark the creator's print settings as changed, so Snapmaker's tuned values were used for them: wall loops 3 → 2, /);
  assert.match(result.stdout, /Kept \d+ of this file's print settings that weren't marked as changed, such as wall loops \(3\)/);
  assert.match(result.stdout, /\n {4}Strength > Walls > Wall loops: 2 → 3\n/);
  assert.match(result.stdout, /\n {4}Strength > Top\/bottom shells > Top surface pattern: monotonicline → concentric\n/);
  // Speeds keep their own rules: none of them is among the differences.
  assert.doesNotMatch(result.stdout, /\n {4}Speed > /);
});

test("on a Bambu Studio project, and on an OrcaSlicer save that kept its marks, keeping the file's settings changes nothing", async () => {
  for (const file of ["bambu-studio-2.8.4.57-beta.3mf", "orcaslicer-2.5.3-fresh-reset.3mf"]) {
    const result = await compare(fixture(file));
    assert.equal(result.code, 0, file);
    assert.match(result.stdout, /Saved again with the creator's print settings unmarked: no\n/, file);
    assert.doesNotMatch(result.stdout, /saved again in a second slicer that doesn't mark/, file);
    assert.match(result.stdout, /"Keep this file's print settings" changed nothing/, file);
    assert.match(result.stdout, /\n {2}0 print settings differ:\n/, file);
  }
});

test("--out writes the conversion with the file's print settings kept", async () => {
  const dir = await mkdtemp(join(tmpdir(), "a2o-print-settings-"));
  const out = join(dir, "kept.3mf");
  const result = await compare(fixture("orcaslicer-2.5.3-reset.3mf"), "--out", out);
  assert.equal(result.code, 0);
  const settings = JSON.parse(strFromU8(unzipSync(new Uint8Array(await readFile(out)))["Metadata/project_settings.config"]));
  assert.equal(settings.top_surface_pattern, "concentric");
  assert.equal(settings.wall_loops, "3");
});

test("a file that isn't a project, or none at all, exits 2 with a sentence", async () => {
  const dir = await mkdtemp(join(tmpdir(), "a2o-print-settings-"));
  const bad = join(dir, "not-a-project.3mf");
  await writeFile(bad, "not a zip");
  const broken = await compare(bad);
  assert.equal(broken.code, 2);
  assert.match(broken.stderr, /can't be read as a 3MF project/);
  const missing = await compare(join(dir, "missing.3mf"));
  assert.equal(missing.code, 2);
  assert.match(missing.stderr, /missing\.3mf: can't be read \(ENOENT\)/);
  assert.equal((await compare()).code, 2);
});
