---
"any2orca": minor
---

Features: **`inspect()` says whether a project was saved again with its print settings unmarked.** `Inspection.printSettingsUnmarked` is true for a project saved again in a second slicer that left the creator's print settings unmarked, the only kind of file `printSettings: "file"` changes, so a UI can offer that option for such a file alone. The print-settings example prints it. Two more test projects show OrcaSlicer saves that keep their marks: the shared scene saved in OrcaSlicer 2.5.3 and in 2.3.2, each started on an empty settings folder.
