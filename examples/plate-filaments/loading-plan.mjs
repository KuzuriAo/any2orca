// SPDX-License-Identifier: MIT
// Lists the filaments each plate of a project uses: what to load for it on a
// Snapmaker U1, how each filament is used and up to what height, and which
// plates need more filaments at the same height than the U1 prints with.
// It reads the project as it is; nothing is converted or written.
//
//   node loading-plan.mjs <project.3mf> [more.3mf ...] [--json | --swap-sheet | --color-list] [--snapmaker-orca-version <x.y.z>]
//
// For a plate with more filaments than the U1 has toolheads, but no more at
// the same height, it says how it prints on them: which filaments to load,
// which share a toolhead one after the other, the layers the pause for each
// change can go on (as Snapmaker Orca's layer slider numbers them), and
// whether the project already has a pause there.
//
// --swap-sheet prints those plates' steps instead, to copy or print and follow
// at the printer: the pauses to add, what to load, and what to take out and
// load at each pause.
//
// --color-list prints the colors each plate prints in instead, layer by layer,
// to paste beside a model you share: from the file's own layers, so it stays
// right above a base of thicker layers.
//
// It also says when a plate uses a filament above the number the Snapmaker
// Orca release you slice with prints in every layer (2.4.0 to 2.4.3 can
// leave filament 17 and up out of some layers when the filament 16 numbers
// below it prints on the same plate); --snapmaker-orca-version picks the
// release, the newest by default.
//
// Exits 1 when a plate needs more filaments at once than the U1 has
// toolheads, so a publishing script can stop on a project that can't print
// as it is; 2 when a file can't be read.
import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";
import { Any2orcaError, colorList, colorListText, inspect, loadCatalog, planFilamentSwaps, swapSheet, swapSheetText } from "any2orca";
import { bundledProfileSource } from "any2orca/node";

/** The U1 prints with four filaments at a time, one per toolhead. */
const TOOLHEADS = 4;

// npm runs an example's script in the example's own folder; INIT_CWD is where you ran npm, so a relative path means what you typed.
const fromHere = (path) => resolve(process.env.INIT_CWD ?? process.cwd(), path);

let args;
try {
  args = parseArgs({ allowPositionals: true, options: { json: { type: "boolean", default: false }, "swap-sheet": { type: "boolean", default: false }, "color-list": { type: "boolean", default: false }, "snapmaker-orca-version": { type: "string" } } });
} catch (error) {
  console.error(error.message);
  process.exit(2);
}
if (args.positionals.length === 0) {
  console.error("Usage: node loading-plan.mjs <project.3mf> [more.3mf ...] [--json | --swap-sheet | --color-list] [--snapmaker-orca-version <x.y.z>]");
  process.exit(2);
}

// The release's own limit comes from the profile catalog; a release any2orca doesn't have is refused, with the list.
let release;
try {
  const catalog = await loadCatalog(bundledProfileSource());
  const version = args.values["snapmaker-orca-version"];
  release = version === undefined ? catalog : await catalog.forRelease(version);
} catch (error) {
  console.error(error instanceof Any2orcaError ? error.message : `The profile catalog can't be read: ${error.message}`);
  process.exit(2);
}
const sharedLayerLimit = release.sharedLayerFilamentLimit;
const slicer = `${release.index.slicer.name} ${release.index.slicer.version}`;

/** The plate's filaments above the release's limit whose partner, the filament that many numbers below, is on the plate too: the ones that can go missing. */
function aboveSharedLayerLimit(plate) {
  if (sharedLayerLimit === null) return [];
  const onPlate = new Set(plate.filaments.map((f) => f.slot));
  return [...onPlate].filter((slot) => slot > sharedLayerLimit && onPlate.has(slot - sharedLayerLimit));
}

/** What a plate's filaments mean for a U1: fine, needs filament changes at pauses, or can't print as it is. */
function verdict(plate, swapPlan) {
  if (plate.mostAtOnce > TOOLHEADS) return "too-many-at-once";
  // A null layer means no way was found: every layer some change could pause on already has a color change or other mark.
  if (swapPlan?.shared.some((head) => head.swaps.some((s) => s.suggestedLayer === null))) return "no-free-layer";
  return plate.filaments.length > TOOLHEADS ? "needs-changes" : "fits";
}

const USES = { object: "its objects", part: "a part", paint: "paint", "height-range": "a height range", support: "supports", "layer-change": "a tool change at a layer" };

let exitCode = 0;
const results = [];

for (const arg of args.positionals) {
  const name = basename(arg);
  let inspection;
  try {
    inspection = inspect(new Uint8Array(await readFile(fromHere(arg))));
  } catch (error) {
    // An Any2orcaError's message is written for the person; anything else is a problem reading the file itself.
    console.error(`${name}: ${error instanceof Any2orcaError ? error.message : `can't be read (${error.code ?? "unknown error"})`}`);
    exitCode = 2;
    continue;
  }
  const plates = inspection.plateFilaments
    .filter((plate) => plate.filaments.length > 0)
    .map((plate) => {
      // Which filaments share a toolhead and where the pauses go; null when the plate needs none, or can't have one.
      const swapPlan = planFilamentSwaps(plate, TOOLHEADS, inspection.layerHeight ?? 0.2);
      return { ...plate, verdict: verdict(plate, swapPlan), aboveSharedLayerLimit: aboveSharedLayerLimit(plate), swapPlan };
    });
  if (plates.some((plate) => plate.verdict === "too-many-at-once" || plate.verdict === "no-free-layer") && exitCode === 0) exitCode = 1;
  results.push({ file: name, filaments: inspection.filaments, plates });
  if (args.values.json) continue;
  if (args.values["swap-sheet"]) {
    // Null for a plate with a plan and no steps to follow; the plan without this option says why.
    const sheets = plates.flatMap((plate) => (plate.swapPlan && swapSheet(plate.swapPlan, plate, inspection.filaments)) ?? []);
    console.log(`${name}\n\n${sheets.length > 0 ? sheets.map(swapSheetText).join("\n") : "No plate has filament changes to follow.\n"}`);
    continue;
  }
  if (args.values["color-list"]) {
    // Null where whole layers don't have one color each (paint, parts, objects in different colors), so there is no list to give.
    const lists = plates.map((plate) => {
      const list = colorList(plate, inspection.filaments);
      return `Plate ${plate.plate}\n${list ? colorListText(list) : "No color list: its colors aren't set by layer alone, or its layers can't be numbered.\n"}`;
    });
    console.log(`${name}\n\n${lists.join("\n")}`);
    continue;
  }

  console.log(`${name}: ${plates.length} plate${plates.length === 1 ? "" : "s"} with objects, ${inspection.filaments.length} filament${inspection.filaments.length === 1 ? "" : "s"}`);
  for (const plate of plates) {
    const count = plate.filaments.length;
    const summary =
      plate.verdict === "too-many-at-once"
        ? `needs ${plate.mostAtOnce} filaments at the same height; the U1 prints with ${TOOLHEADS}`
        : plate.verdict === "no-free-layer"
          ? `${count} filaments, ${plate.mostAtOnce} at the same height: no way found to print it, since it needs more pauses than it has free layers for`
        : plate.verdict === "needs-changes"
          ? `${count} filaments, ${plate.mostAtOnce} at the same height: prints with filament changes at pauses`
          : `load ${count} filament${count === 1 ? "" : "s"}`;
    console.log(`  Plate ${plate.plate}: ${summary}`);
    if (plate.swapPlan && plate.verdict !== "no-free-layer") {
      console.log(`    Load ${plate.swapPlan.load.join(", ")} to start`);
      const asked = new Set();
      for (const head of plate.swapPlan.shared) {
        const changes = head.swaps.map((s) => {
          const range = s.pauseLayers ? `a pause on a layer from ${s.pauseLayers.first} to ${s.pauseLayers.last}` : `a pause between ${s.after} and ${s.before} mm`;
          if (s.pauses.length > 0) return `${s.outgoing} to ${s.incoming}: ${range} (already at ${s.pauses.map((p) => (p.layer !== undefined ? `layer ${p.layer}` : `${p.height} mm`)).join(", ")})`;
          // Several changes can share one pause: ask for it once.
          if (asked.has(s.suggestedLayer)) return `${s.outgoing} to ${s.incoming}: the same pause on layer ${s.suggestedLayer}`;
          if (s.suggestedLayer) asked.add(s.suggestedLayer);
          return `${s.outgoing} to ${s.incoming}: ${s.suggestedLayer ? `a pause on layer ${s.suggestedLayer}` : range} (none there yet)`;
        });
        console.log(`    Filaments ${head.filaments.join(", then ")} share a toolhead; ${changes.join("; ")}`);
      }
    }
    if (plate.aboveSharedLayerLimit.length > 0) {
      console.log(`    ${slicer} can leave filament ${plate.aboveSharedLayerLimit.join(", ")} out of some layers here, since the filament ${sharedLayerLimit} numbers below prints on this plate too: check the sliced preview`);
    }
    for (const use of plate.filaments) {
      const filament = inspection.filaments[use.slot - 1];
      const label = filament ? `${filament.color}  ${filament.type}  ${filament.colorName?.name ?? filament.presetName}` : "(not in the project's filament list)";
      const how = use.uses.map((u) => USES[u] ?? u).join(", ");
      console.log(`    ${String(use.slot).padStart(2)}  ${label}  (${how}; ${use.from} to ${use.to} mm)`);
    }
    // The thinnest and thickest layer the plate prints: compare them with the range Snapmaker's profiles use for your nozzle (0.08 to 0.32 mm for 0.4 mm).
    if (plate.layerHeights) {
      const { thinnest, thickest } = plate.layerHeights;
      console.log(`    Layers: ${thinnest === thickest ? `${thinnest} mm` : `${thinnest} to ${thickest} mm`}`);
    }
  }
}

if (args.values.json) console.log(JSON.stringify(results, null, 2));
process.exit(exitCode);
