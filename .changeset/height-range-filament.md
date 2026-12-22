---
"any2orca": patch
---

Fixes: **A filament set for a range of heights replaces the object's own there.** any2orca counted the object's filament as printing to the top of the object, also where a height range gives those layers another one. So a plate that prints one color at a time could look like it needs two or three at the same height, and its note could ask for more filament changes than the print needs. Each layer now counts for the filament set at its middle, as in the slicer, and a range's filament for the same layers the slice gives it. No converted file changes.
