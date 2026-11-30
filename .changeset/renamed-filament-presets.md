---
"any2orca": minor
"any2orca-profiles": minor
---

Features: **A filament preset's old name is read as that preset.** Snapmaker Orca 2.4.2 renamed the 0.4 mm nozzle's filament presets and opens a project that names one the old way as the renamed preset. any2orca now does the same: converting for 2.4.2, a filament named `Snapmaker PLA Basic @U1` (the name a project saved in 2.4.1 carries) is Snapmaker PLA Basic, so a filament option keeps it, under its new name, rather than matching it to another preset by its product line, and with Original it takes that preset's G-code. In the profile data, each printer's entry in `filamentNames` has `renamed`, a renamed preset's old names, each to its current name; in the library, `FilamentNameTable` gains the optional `renamed` field.
