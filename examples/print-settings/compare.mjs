// SPDX-License-Identifier: MIT
// Converts a project twice, with only the print settings it marks as changed (the default) and with the file's
// print settings kept (printSettings: "file"), and shows what the second way changes.
//
//   node compare.mjs <project.3mf> [--out <file.3mf>]
//
// A project saved again in a second slicer can hold the creator's choices without marking them as changed:
// OrcaSlicer, opening a Bambu Studio project, can name its presets after that file and mark only later changes.
// inspect().printSettingsUnmarked says whether a file is one. Converted the default way, those settings take the U1
// profile's tuned values, and a note says which; with the file's print settings kept, they stay the creator's. On any
// other file the option changes nothing. Speeds and accelerations keep their own rules either way.
//
// --out writes the conversion with the file's print settings kept. Exits 2 when the project can't be read.
import { readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";
import { Any2orcaError, diffSettings, loadCatalog, openProject } from "any2orca";
import { bundledProfileSource } from "any2orca/node";
import { unzipSync } from "fflate";

// npm runs an example's script in the example's own folder; INIT_CWD is where you ran npm, so a relative path means what you typed.
const fromHere = (path) => resolve(process.env.INIT_CWD ?? process.cwd(), path);
const fail = (message) => {
  console.error(message);
  process.exit(2);
};
const settingsOf = (output) => JSON.parse(new TextDecoder().decode(unzipSync(output)["Metadata/project_settings.config"]));

let args;
try {
  args = parseArgs({ allowPositionals: true, options: { out: { type: "string" } } });
} catch (error) {
  fail(error.message);
}
if (args.positionals.length !== 1) fail("Give one project: node compare.mjs <project.3mf> [--out file.3mf]");
const [input] = args.positionals;

let bytes;
try {
  bytes = new Uint8Array(await readFile(fromHere(input)));
} catch (error) {
  fail(`${basename(input)}: can't be read (${error.code ?? "unknown error"})`);
}

try {
  const catalog = await loadCatalog(bundledProfileSource());
  const project = openProject(bytes);
  const changed = await project.convert({ profiles: catalog, stamp: false });
  const file = await project.convert({ profiles: catalog, stamp: false, printSettings: "file" });
  const settingsNote = (report) => report.notes.filter((n) => n.topic === "settings").map((n) => n.text);

  console.log(`${basename(input)}`);
  console.log(`  Saved again with the creator's print settings unmarked: ${project.inspect().printSettingsUnmarked ? "yes" : "no"}`);
  console.log("  Only what the file marks as changed (the default):");
  for (const text of settingsNote(changed.report)) console.log(`    ${text}`);
  console.log("  With the file's print settings kept:");
  for (const text of settingsNote(file.report)) console.log(`    ${text}`);

  const diff = diffSettings({ label: "default", settings: settingsOf(changed.output) }, { label: "kept", settings: settingsOf(file.output) }, { groups: ["print"] });
  const rows = diff.groups.flatMap((g) => g.rows).filter((r) => r.status !== "same");
  console.log(`  ${rows.length} print setting${rows.length === 1 ? "" : "s"} differ:`);
  for (const row of rows) console.log(`    ${row.label}: ${row.a ?? "(none)"} → ${row.b ?? "(none)"}`);

  if (args.values.out) {
    await writeFile(fromHere(args.values.out), file.output);
    console.log(`Wrote ${basename(args.values.out)}, with the file's print settings kept`);
  }
} catch (error) {
  fail(error instanceof Any2orcaError ? error.message : `${basename(input)}: ${error.message}`);
}
