# Keeping a file's print settings

A project saved again in a second slicer can hold the creator's choices without marking them as changed. OrcaSlicer, for one, treats the presets it loads from a Bambu Studio project as its baseline, so it marks only what is changed after that. any2orca takes only the print settings a file marks as changed, so those choices take the U1 profile's tuned values, and a note says which. The `printSettings: "file"` option keeps them instead.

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
  Only what the file marks as changed (the default):
    This file marks none of its print settings as changed, so Snapmaker's tuned values were used for them: wall loops 3 → 2, top surface pattern "Concentric" → "Monotonic line", sparse infill pattern "Gyroid" → "Grid", and 16 more. ...
  With the file's print settings kept:
    Kept 19 of this file's print settings that weren't marked as changed, such as wall loops (3) and top surface pattern (Concentric).
  19 print settings differ:
    ...
    Strength > Walls > Wall loops: 2 → 3
    Strength > Top/bottom shells > Top surface pattern: monotonicline → concentric
    Strength > Infill > Sparse infill pattern: grid → gyroid
    ...
```

## What the option takes

Print settings from Snapmaker Orca's Quality, Strength, Support and Others pages: walls, shells, infill, seams, supports, ironing, fuzzy skin and the like (`FILE_PRINT_SETTING_KEYS` lists them). It leaves out speeds, accelerations and jerk, which keep their own rules (a file's unmarked speed is most likely its printer's own default), the layer height, which picks the profile, G-code output, and the source printer's own settings. Line widths are kept only when the file is converted for the nozzle size it was set up for.

On a project that marks its changes, keeping the file's settings also keeps the source printer's own values for the settings the creator didn't touch. Use it when a project's notes say it marks none of its print settings, or when you know the file holds what you want.

## Test it

```sh
npm test -w @any2orca/example-print-settings
```
