# any2orca

Convert Bambu Studio, OrcaSlicer, Creality Print, Anycubic Slicer Next, ElegooSlicer, Flash Studio, QIDI Studio and PrusaSlicer `.3mf` projects to Snapmaker U1 / Orca format, entirely on your own machine. One package: a command-line tool, a library for Node and browsers, and a ready-made Web Worker.

Formerly bambu2orca and the `@kuzuri.ao/b2o` CLI. Same conversion, now local: no account, no API key, no quota, and nothing you convert is sent anywhere.

## Command line

```sh
npx any2orca convert model.3mf            # writes model_U1.3mf next to it
npx any2orca convert *.3mf --out-dir converted   # also in Command Prompt and PowerShell
npx any2orca convert bundle.zip           # a zip of several .3mf files is a batch
npx any2orca profiles                     # the profiles --profile accepts
npx any2orca inspect model.3mf            # what a project holds: printer, filaments, each plate's filaments
```

Useful options:

| Option | What it does |
|---|---|
| `--nozzle <size\|match>` | The nozzle size your U1 has, which the file is made for: 0.2, 0.4 (default), 0.6 or 0.8, or `match` for the creator's size. `any2orca nozzle 0.6` saves it for every conversion |
| `--profile <id>` | Use this profile instead of matching one |
| `--snapmaker-orca-version <x.y.z>` | Convert for the Snapmaker Orca release you slice with (default: the newest) |
| `--high-flow`, `--high-flow-toolheads 1,3` | All toolheads, or only these, have the Liber High Flow Hotend |
| `--hardened-nozzle` | Your nozzles are hardened steel instead of the stock stainless 0.4 |
| `--filament-compliance snapmaker\|polymaker\|generic` | Set filaments to Snapmaker, Polymaker or Generic presets, with their own settings, for Snapmaker Space |
| `--dry-run` | Show what would happen, without writing files |
| `--watch <folder>` | Convert each new file that appears in a folder |
| `--archive-dir <dir>`, `--skip-existing` | For batches: move finished originals away, or skip files already converted |
| `--profiles-dir <dir>` | Use your own profile catalog |

`any2orca convert --help` lists them all. The exit code is 1 if any file failed.

The full reference, with exit codes, the state file and `telemetry`, is in [`docs/cli.md`](https://github.com/KuzuriAo/any2orca/blob/main/docs/cli.md).

## Library

Every exported function and type is in the [API reference](https://docs.any2orca.com). The common paths are below.

### Convert a file

```js
import { readFile, writeFile } from "node:fs/promises";
import { convert } from "any2orca";
import { bundledProfileSource } from "any2orca/node";

const { output, report } = await convert(await readFile("model.3mf"), { profiles: bundledProfileSource() });
await writeFile("model_U1.3mf", output);
console.log(report.profile.displayName, report.notes);
```

### Convert in a UI

Open the project once, and convert as often as the user changes options:

```js
import { openProject } from "any2orca";

const project = openProject(bytes);
const info = project.inspect(); // plates, objects and footprints, filament colors, nozzle, layer height
const choice = await project.matchProfile(profiles);
const { output, report } = await project.convert({ profiles, profileId: choice.profileId });
```

Never re-implement profile matching in a UI: use `matchProfile()`, so every UI picks the same profile for the same file.

[Build your own UI](https://github.com/KuzuriAo/any2orca/blob/main/docs/build-your-own-ui.md) has the rules every front end must follow.

### What a conversion keeps

- **Every filament.** All of them stay in the output, with their colors, brands, types and order, however many. The U1 loads four at a time, but a project can use many more, swapped in at the pauses the user plans in Snapmaker Orca, and that planning depends on the file's own order.
- **The model's own metadata.** The designer, license, copyright, title and description in `3D/3dmodel.model` stay as they were. Only `Application` changes, to the Snapmaker Orca release the file is made for.

A project with fewer than four filaments gets copies of its last one, up to the U1's four toolheads, each in a new color. Snapmaker Orca adds the same ones when a project is switched to the U1. No object uses them, and What changed says so.

`report.filaments` lists each of the source's slots with the name it had and the name it has.

### Which filaments each plate uses

The U1 prints with four filaments at a time. `info.plateFilaments` says what to load for each plate, and `report.plateFilaments` is the same for the converted file.

| Field | What it says |
|---|---|
| `filaments` | Each filament the plate uses, how (`uses`: its objects, a part, paint, a range of heights, supports, a tool change at a layer) and between which heights (`from` and `to`, in mm) |
| `mostAtOnce` | The most filaments the plate needs at the same height |
| `mostAtOnceInOneObject` | The most any one object needs, on a plate with several. Moving objects to another plate can only help when this is four or fewer |
| `pauses` | The plate's pauses, each with the layer Snapmaker Orca's layer slider shows it on (`layer`) and the layer the print stops before (`stopsBefore`) |
| `markedLayers` | The layers that already have a color change, a pause or custom G-code |
| `hiddenMarks` | The marks the layer slider doesn't show, because an earlier one in the file is on the same layer. Any edit on the slider deletes them |

- **Layer numbers.** Where the plate's layers can be worked out from the file, each filament also has `firstLayer` and `lastLayer`, numbered from 1 as the layer slider numbers them. A filament that is done and comes back has `spans`, one for each run.
- **`mostAtOnce` is an estimate.** The heights are read from the model, not from a slice. A filament counts from the lowest to the highest point it is used at, except between two separate runs where the layers are known.
- **In words.** `report.notes` says when a plate needs more filaments at once than the U1 has toolheads, or needs filament changes at pauses.

Every field is in the reference: [`PlateFilaments`](https://docs.any2orca.com/interfaces/index.PlateFilaments).

### Plates with more than four filaments

A plate can use more filaments than the U1 has toolheads, as long as it needs no more than four at the same height. Some filaments then share a toolhead, and the print pauses while you change them. `planFilamentSwaps()` works out how, and `swapSheet()` turns the plan into steps to follow at the printer:

```js
import { planFilamentSwaps, swapSheet, swapSheetText } from "any2orca";

for (const plate of info.plateFilaments) {
  const plan = planFilamentSwaps(plate, 4); // null when the plate needs no plan, or can't have one
  const sheet = plan && swapSheet(plan, plate, info.filaments);
  if (sheet) console.log(swapSheetText(sheet));
}
```

A plan ([`SwapPlan`](https://docs.any2orca.com/interfaces/index.SwapPlan)) says:

- which filaments to load at the start (`load`);
- which filaments share a toolhead, one after the other (`shared`);
- for each change, the layers its pause can go on (`pauseLayers`), and which of the plate's pauses are already there (`pauses`);
- for a change with no pause yet, a layer to add one on (`suggestedLayer`). It is never a layer with a color change, where Snapmaker Orca can't add a pause, and several changes get the same layer when one stop can serve them.

`report.swapPlans` holds the plan for each such plate of the converted file, and the plate's note says it in words. The layer numbers are worked out from the file, not from a slice, so check the sliced preview before printing.

These give the steps or the colors as data, and as text to copy, print or share:

| Function | What it gives | Command line |
|---|---|---|
| `swapSheet()`, `swapSheetText()` | The steps in order, with each filament's name: what to set in Snapmaker Orca, what to load, and what to take out and load at each pause | `any2orca inspect --swap-sheet` |
| `colorList()`, `colorListText()` | The colors a plate prints in by layer, with each pause, to paste beside a shared model. Null unless the plate's colors are set by layer alone | `any2orca inspect --color-list` |

The [plate-filaments example](https://github.com/KuzuriAo/any2orca/tree/main/examples/plate-filaments) prints a loading plan, the steps and the color list.

**Filament 17 and up.** Snapmaker Orca 2.4.0 to 2.4.3 can leave a filament numbered 17 or higher out of some layers when the filament 16 numbers below it prints on the same plate. A conversion notes a plate this can happen on. `catalog.sharedLayerFilamentLimit` is the limit for a release: 16 for these, null for a release without it. [Snapmaker Orca releases](https://github.com/KuzuriAo/any2orca/blob/main/docs/snapmaker-orca-releases.md) says why.

### Layer heights

Snapmaker's U1 profiles use these layer heights:

| Nozzle | Layer heights |
|---|---|
| 0.2 mm | 0.04 to 0.14 mm |
| 0.4 mm | 0.08 to 0.32 mm |
| 0.6 mm | 0.12 to 0.42 mm |
| 0.8 mm | 0.16 to 0.56 mm |

- **The creator's layers are kept.** When some fall outside your nozzle's range, a note under the topic `layers` says so, since Snapmaker Orca slices them as they are, with no warning.
- **One layer height instead.** The `layerHeight` option (in mm) replaces the creator's variable layer heights and the ones set on objects or for ranges of an object's height. Pick a height that one of the nozzle's profiles has: `catalog.list({ nozzleDiameter })` gives the profiles, each with its `layerHeight`. `report.notes` says what was replaced, and the file's version note records it.
- **What a plate prints.** Each entry of `info.plateFilaments` has `layerHeights`, its thinnest and thickest layer in mm (the first layer aside), and `layerRuns`, its layers from the bottom up as runs of equally thick ones.

### Profiles

Profiles come from a source you pass in; the library never fetches anything on its own:

| Source | Use |
|---|---|
| `bundledProfileSource()` from `any2orca/node` | The installed `any2orca-profiles` package |
| `dirProfileSource(dir)` from `any2orca/node` | A catalog folder (newer or custom profiles) |
| `fetchProfileSource(url)` | A copy of `any2orca-profiles/data` served by your site |
| `memoryProfileSource({ index, profiles })` | Data you already have in memory |
| Your own `{ readIndex, readProfile }` | Anything else |

Your own source can have two more functions:

- `release(path)` serves older Snapmaker Orca releases.
- `readSource(path)` serves the PrusaSlicer presets (`sources/prusaslicer/*.json`). Without it, a PrusaSlicer project has every mapped print setting carried.

### Snapmaker Orca releases

A catalog holds the profiles of each Snapmaker Orca release any2orca supports, and conversions use the newest unless you pass `snapmakerOrcaVersion`:

```js
const catalog = await loadCatalog(profiles);
catalog.releases(); // [{ version, application, isDefault }, ...], newest (the default) first
const { output } = await convert(bytes, { profiles: catalog, snapmakerOrcaVersion: "2.4.0" });
```

- **Pick the release the user slices with.** Snapmaker Orca's command line stops at a value an older release doesn't accept.
- **A release the catalog doesn't hold** throws `Any2orcaError` with code `release_not_found`.
- **Everything else that reads profiles** (`matchProfile`, `extractPreset`, `resolvePreset`, `diffReference`) takes the catalog from `catalog.forRelease(version)`.

More in [Snapmaker Orca releases](https://github.com/KuzuriAo/any2orca/blob/main/docs/snapmaker-orca-releases.md).

### Presets

A preset is your own tuned print settings, applied to other files:

```js
import { extractPreset } from "any2orca";

const { preset, changes, notes } = await extractPreset(tunedBytes, { profiles }); // show changes, ask for a name
const { output, report } = await project.convert({ profiles, preset: { ...preset, name: "My settings" } });
```

`parsePresetFile()` and `serializePresets()` read and write the `any2orca-presets` file format, with size and count limits. More in [Presets](https://github.com/KuzuriAo/any2orca/blob/main/docs/presets.md).

### Compare settings

| Function | What it does | Guide |
|---|---|---|
| `report.whatChanged`, `formatWhatChanged()` | What the conversion changed, grouped by why; as text with `formatWhatChanged()`, and with every difference when you pass `explain: true` | [What changed](https://github.com/KuzuriAo/any2orca/blob/main/docs/what-changed.md) |
| `diffSettings()` | Compare any two sets of settings | [Compare settings](https://github.com/KuzuriAo/any2orca/blob/main/docs/compare-settings.md) |

### What stays stable

Everything the library exports is supported, and a release only adds to it:

- **Options and results.** A new option is optional, and a result can gain fields.
- **Interfaces you implement yourself**, such as `ProfileSource`, only gain optional members.
- **Lists of values the library returns** (a source maker, an error code, a change reason, a conversion stage, a diff status) can gain values, so handle one you don't recognize. Each list's known values are exported next to its type, for example `SOURCE_VENDORS` beside `SourceVendor`.
- **File formats** (the output stamp, a presets file, the profile catalog, the stats event) change shape only with a new version number, and older ones keep being read.
- **Removals.** Nothing is removed or renamed outside a major release, and only after a deprecation notice.

The same holds for the CLI's commands, flags, exit codes and JSON output, and for the partner hand-off. Checks in CI compare the API's shape, and the CLI's commands and options, with committed records, so a change to either is deliberate.

## Web Worker

```js
import { createConverterWorker } from "any2orca/worker";
import ConverterWorker from "any2orca/worker-entry?worker"; // Vite; or new Worker(new URL(...), { type: "module" })

const converter = createConverterWorker(new ConverterWorker(), { profilesUrl: "/profiles/" });
const { project, inspection } = await converter.open(bytes, { transfer: true });
const { output, report } = await project.convert({ onProgress: (stage) => console.log(stage) });
```

The converter also compares settings (`converter.diff()`), and makes, checks and applies presets (`project.extractPreset()`, `converter.resolvePreset()`, `project.convert({ preset })`).

Copy `node_modules/any2orca-profiles/data/` to your site's `/profiles/` folder. The worker fetches `index.json` and only the profile files it uses.

If the worker fails to load or stops (out of memory on a very large file, say), every call in flight is rejected with a message saying so, and later calls are refused at once; the failed worker stays dead. To keep going after one oversized file, listen for the `Worker`'s `error` event, create a new `Worker` and a new converter from it, and open the other files again; nothing from the old one carries over.

## Errors and messages

A call that fails throws `Any2orcaError`. Its `code` is stable, so a UI can branch on it:

| Code | Meaning |
|---|---|
| `invalid_file` | Not a readable 3MF: a damaged zip, missing project files, unsafe entries |
| `unsupported_slicer` | A readable project from a slicer this doesn't convert (SuperSlicer, say, or an older AnycubicSlicer, both built on PrusaSlicer); `error.slicer` names it |
| `too_large` | The project unpacks to more than the size limit (2 GB by default) |
| `invalid_project` | A readable 3MF whose settings or objects are malformed or over a limit |
| `profile_not_found` | The profile id isn't in the catalog and wasn't retired |
| `release_not_found` | The Snapmaker Orca release isn't one the catalog holds |
| `profile_data` | The profile catalog itself is missing or malformed |
| `invalid_preset` | A preset or presets file that is malformed, over a limit, or can't be used with the options given |
| `preset_base_unknown` | A preset can't be made from this file: it isn't set up for a profile in the catalog |

### Showing messages and notes

The error's message, and every entry in `report.notes`, is written for the person converting and doesn't name the library. Any app can show it as it is.

- **One list.** `notes` holds every note once, sorted by topic, each topic's headline first, with the filament slots it names (`slots`, 1-based).
- **Topics**, in order (`NOTE_TOPICS`): `filament-diameter`, `plate-filaments`, `nozzle`, `profile`, `layers`, `filament-presets`, `source`, `settings`, `plates`.
- **Older shapes.** `report.warnings`, `report.profileNotes` and `filamentNotes(report)` hold the same sentences, so show `notes` or those, not both.
- **Never branch on the text.** The wording can change in any release. Use the error's `code`, or whether there are any notes at all.

### A report to paste into a bug report

`problemReport({ inspection, report, error, stage, options, catalog, app })` returns a text summary of what was converted and what came of it, for a "Copy report" button or a log.

- **What's in it:** versions, where it ran (`describeEnvironment()`), the project's slicer, printer and counts, its filaments and each plate's, the options, the result or the error's code and step, and the notes.
- **What isn't:** no file name, object names, paths or error message. A note's text is included only when the wording can't quote the file (`PLAIN_NOTES` lists them); any other note appears as its topic.
- **Nothing is sent.** It only builds the text.

## Strict content security policies

The library evaluates no code, so it runs under a policy without `'unsafe-eval'`, such as a browser extension's or any2orca.com's.

- **Why this needs care:** the library checks its input with zod. zod can compile faster parsers with the `Function` constructor, and first calls it once to see whether it may. A strict policy refuses that call and reports a violation.
- **What the library does:** as it loads, before it creates any schema, it turns zod's compiled parsers off (zod's `jitless` setting). Parsing gives the same results, and conversions take the same time.
- **Your own zod schemas:** the setting is shared by every copy of zod in the same page or worker, so they parse the plain way too. To keep compiled parsers for them, call `z.config({ jitless: false })` before importing any2orca.
- **Store linters:** a linter that reads the code instead of running it (Firefox's `web-ext lint`) still reports one `DANGEROUS_EVAL` warning, for zod's check, which never runs. [`examples/plugin-extension`](https://github.com/KuzuriAo/any2orca/tree/main/examples/plugin-extension) removes it with a small Vite plugin, and explains it for a store's reviewers.

## What leaves your machine

Your files never do. The library makes no network requests. The CLI makes at most two kinds:

| Request | Goes to | Sends | When | Turn off |
|---|---|---|---|---|
| Update check | npm registry | the package name | at most once a day, in an interactive terminal, never in CI | `NO_UPDATE_NOTIFIER=1`, `--no-update-notifier`, or `any2orca telemetry update-check off` |
| Usage stats | a collector you set with `ANY2ORCA_STATS_ENDPOINT` | one small event per conversion (`any2orca telemetry show` lists every field) | only if you turn it on | off unless `any2orca telemetry on`; `DO_NOT_TRACK=1` always wins |

`any2orca telemetry show` prints all of this, plus every stats event actually sent from your machine. `--dry-run-telemetry` prints the event for a file instead of sending it.

## Output stamp

Every converted file gets a small entry, `Metadata/any2orca.json`.

- **What's in it:** the any2orca version, the profile catalog version, the profile used and the options chosen.
- **Why:** so a file can be recognized later. When a bug is fixed, the version inside tells you whether a file came from an affected release, and bug reports get exact details.
- **What isn't:** no file names, paths, times or identifiers. Nothing reads it back by itself, and nothing is sent anywhere.
- **To leave it out:** pass `stamp: false` to `convert()`, or `--no-stamp` on the command line. `decodeStamp()` reads it back.

Details: [`docs/output-stamp.md`](https://github.com/KuzuriAo/any2orca/blob/main/docs/output-stamp.md).

## Limits

Files are read in memory, with limits that protect your machine from a malicious file:

| Limit | Value |
|---|---|
| Unpacked size, in total | 2 GB by default. `maxUnpackedBytes` in code or `--max-unpacked` on the command line raises it, up to 16 GB. Converting needs about twice the unpacked size in memory, and a project over 1 GB comes with a warning saying so. |
| Zip entries | At most 10,000 |
| Compression | No entry over 10 MB, and no whole file, compressing more than 100:1 |
| Entry names | At most 1,024 characters, and no unsafe paths |
| Main model file (`3D/3dmodel.model`) | At most 500 MB. Projects saved with their meshes as separate part files have no such limit. |
| Project settings | At most 2 MB, and 64 levels deep |
| Objects | At most 1,000 |

## License

MIT.

The profile data (`any2orca-profiles`) is AGPL-3.0-or-later, since it is derived from Snapmaker's AGPL presets. It is a separate package, loaded at runtime. [`NOTICE`](https://github.com/KuzuriAo/any2orca/blob/main/packages/core/NOTICE) credits the data this package includes.

any2orca is an independent project, not affiliated with, endorsed by, or sponsored by Snapmaker, Bambu Lab, Creality, Anycubic, ELEGOO, Flashforge, QIDI, Prusa Research, OrcaSlicer or any other brand or vendor of printers, slicers or filament.
