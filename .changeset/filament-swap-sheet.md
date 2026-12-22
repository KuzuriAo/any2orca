---
"any2orca": minor
---

Features: **The steps for a print that changes filaments at pauses, to copy or print.** `any2orca inspect model.3mf --swap-sheet` lists what to do for each such plate, in order, with a box to tick before each step: the pauses to add in Snapmaker Orca, what to load, what to set when you send the print, and what to take out and load at each pause. Filaments go by name, and a filament that is taken out and comes back later says so at both pauses. For your own code, `swapSheet()` gives the steps as data, each with the filaments it is about, and `swapSheetText()` gives the text. Each plate also has `layerRuns`, its layers as runs of equally thick ones, which give the height of any layer. No converted file changes.
