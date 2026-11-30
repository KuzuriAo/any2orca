# Keeping a file's print settings

A project saved again in a second slicer can hold the creator's choices without marking them as changed. OrcaSlicer, for one, can make presets of a Bambu Studio project's own settings, named after the file it loaded, and then marks only what is changed after that (whether it does depends on how it's set up). any2orca takes only the print settings a file marks as changed, so those choices take the U1 profile's tuned values, and a note says which. The `printSettings: "file"` option keeps them instead. `inspect().printSettingsUnmarked` says whether a file is such a project, from those preset names and OrcaSlicer's version line, before you convert.

- [`compare.mjs`](compare.mjs), about 50 lines: converts a project both ways and prints each way's note and the print settings that differ.
- [`compare.test.mjs`](compare.test.mjs): the tests, on the committed OrcaSlicer and Bambu Studio projects.

There is no build step.

## Run it

From the repository root:

```sh
npm install
npm run start -w @any2orca/example-print-settings -- packages/core/src/test-fixtures/sources/orcaslicer-2.5.3-reset.3mf
```

`@any2orca/example-print-settings` is this folder's name in the repository's workspaces, not a package on npm. Add `--out kept.3mf` to write the conversion with the file's print settings kept.

```
orcaslicer-2.5.3-reset.3mf
  Saved again with the creator's print settings unmarked: yes
  Only what the file marks as changed (the default):
    This project was saved again in a second slicer that doesn't mark the creator's print settings as changed, so Snapmaker's tuned values were used for them: wall loops 3 → 2, top surface pattern "Concentric" → "Monotonic line", sparse infill pattern "Gyroid" → "Grid", and 17 more. ...
  With the file's print settings kept:
    Kept 20 of this file's print settings that weren't marked as changed, such as wall loops (3) and top surface pattern (Concentric).
  20 print settings differ:
    ...
    Strength > Walls > Wall loops: 2 → 3
    Strength > Top/bottom shells > Top surface pattern: monotonicline → concentric
    Strength > Infill > Sparse infill pattern: grid → gyroid
    ...
```

## What the option takes

Print settings from Snapmaker Orca's Quality, Strength, Support and Others pages: walls, shells, infill, seams, supports, ironing, fuzzy skin and the like (`FILE_PRINT_SETTING_KEYS` lists them). It leaves out speeds, accelerations and jerk, which keep their own rules (a file's unmarked speed is most likely its printer's own default), the layer height, which picks the profile, G-code output, and the source printer's own settings. Line widths are kept only when the file is converted for the nozzle size it was set up for.

On any other project the option changes nothing, and a note says so: what such a file doesn't mark is its printer's own preset, not the creator's choice, so the U1 profile's tuned values stay. `orcaslicer-2.5.3-fresh-reset.3mf`, the same scene saved in OrcaSlicer 2.5.3 started on an empty settings folder, kept its marks and is one of those.

## Test it

```sh
npm test -w @any2orca/example-print-settings
```
