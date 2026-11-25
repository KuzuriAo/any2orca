// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { profileListing } from "any2orca";
import { bundledProfileSource } from "any2orca/node";
import { filamentOptions } from "./filamentOptions.mjs";

const run = promisify(execFile);
const script = fileURLToPath(new URL("./listing.mjs", import.meta.url));
const listing = (...args) =>
  run(process.execPath, [script, ...args]).then(
    (r) => ({ code: 0, stdout: r.stdout, stderr: r.stderr }),
    (e) => ({ code: e.code, stdout: e.stdout, stderr: e.stderr }),
  );
const enabled = (options) => options.filter((option) => option.enabled).map((option) => option.label);

test("the page's filament choices, on the listing the worker sends, for every release and nozzle size", async () => {
  const newest = await profileListing(bundledProfileSource());
  assert.ok(newest.releases.length > 1);
  for (const { version } of newest.releases) {
    const real = await profileListing(bundledProfileSource(), { snapmakerOrcaVersion: version });
    assert.equal(real.slicer.version, version);
    // Snapmaker Orca ships Polymaker presets for the 0.4 mm nozzle only.
    assert.deepEqual(enabled(filamentOptions(real, "0.4")), ["Original", "Snapmaker", "Polymaker", "Generic"], version);
    for (const size of ["0.2", "0.6", "0.8"]) {
      const options = filamentOptions(real, size);
      assert.deepEqual(enabled(options), ["Original", "Snapmaker", "Generic"], `${version}, ${size}`);
      assert.deepEqual(options[2], { mode: "polymaker", label: "Polymaker", enabled: false, why: "Snapmaker Orca has Polymaker presets for the 0.4 mm nozzle only." });
    }
  }
});

test("Original comes first and names no option; the others carry the value convert() takes", async () => {
  const options = filamentOptions(await profileListing(bundledProfileSource()), "0.4");
  assert.deepEqual(options[0], { label: "Original", enabled: true });
  assert.deepEqual(options.slice(1).map((option) => option.mode), ["snapmaker", "polymaker", "generic"]);
});

test("a listing with no filament names keeps every choice, and one with no presets for an option says so", async () => {
  const { filamentModes, ...bare } = await profileListing(bundledProfileSource());
  assert.deepEqual(enabled(filamentOptions(bare, "0.6")), ["Original", "Snapmaker", "Polymaker", "Generic"]);
  const none = filamentOptions({ ...bare, filamentModes: { ...filamentModes, polymaker: [] } }, "0.4");
  assert.deepEqual(none[2], { mode: "polymaker", label: "Polymaker", enabled: false, why: "This Snapmaker Orca release has no Polymaker presets." });
  const two = filamentOptions({ ...bare, filamentModes: { ...filamentModes, polymaker: ["0.4", "0.6"] } }, "0.8");
  assert.equal(two[2].why, "Snapmaker Orca has Polymaker presets for the 0.4 and 0.6 mm nozzle only.");
});

test("prints the newest release's nozzle sizes with their profiles and filament choices", async () => {
  const newest = await profileListing(bundledProfileSource());
  const result = await listing();
  assert.equal(result.code, 0);
  assert.ok(result.stdout.startsWith(`${newest.slicer.name} ${newest.slicer.version}, profile data ${newest.dataVersion} (the catalog also holds `));
  assert.match(result.stdout, /\n {2}0\.4 mm nozzle: \d+ profiles, with [\d., ]+ mm layers\n {4}Filament choices: Original, Snapmaker, Polymaker, Generic\n/);
  assert.match(result.stdout, /\n {2}0\.6 mm nozzle: \d+ profiles, with 0\.18, 0\.24, 0\.3 mm layers\n {4}Filament choices: Original, Snapmaker, Generic\n {4}Polymaker is grayed out: Snapmaker Orca has Polymaker presets for the 0\.4 mm nozzle only\.\n/);
});

test("prints an older release when asked, and exits 2 for one the catalog doesn't hold", async () => {
  const oldest = (await profileListing(bundledProfileSource())).releases.at(-1).version;
  const older = await listing("--snapmaker-orca-version", oldest);
  assert.equal(older.code, 0);
  assert.ok(older.stdout.startsWith(`Snapmaker Orca ${oldest}, `));
  const missing = await listing("--snapmaker-orca-version", "1.0.0\u001b[31m");
  assert.equal(missing.code, 2);
  assert.equal(missing.stdout, "");
  assert.match(missing.stderr, /isn't one of the releases this profile catalog holds/);
  assert.ok(!missing.stderr.includes("\u001b"));
});
