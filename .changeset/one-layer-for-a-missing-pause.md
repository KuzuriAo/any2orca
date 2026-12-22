---
"any2orca": minor
---

Fixes: **The note for a missing pause names one layer to add it on.** It used to give a range, which usually ended on a layer with a color change, and Snapmaker Orca can't add a pause there: its layer slider holds one mark per layer. The layer it names now has no color change, pause or other custom G-code, and changes that can share a stop get the same layer, so the print stops as few times as it can. When every layer between two filaments is taken, the note says that no layer is free there. A note about several pauses now says which filament to replace with which at each one. `any2orca inspect` gives the same layers. For your own code, each change in `planFilamentSwaps()` and `report.swapPlans` has the new `suggestedLayer`, and each plate in `plateFilaments` has the new `markedLayers`. No converted file changes.
