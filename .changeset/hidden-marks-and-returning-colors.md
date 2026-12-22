---
"any2orca": minor
---

Fixes: **A plate whose pauses already work isn't asked for another one.** A color can be unloaded at a pause and come back later on the plate. any2orca counted it as loaded the whole time in between, so it could ask for a pause the project doesn't need, or say that the plate can't print. It now checks the project's own pauses: when every filament can keep one toolhead for the whole print, the note says that the pauses work and what to replace at each one. When they don't work, it looks for pauses to add so that a filament can be taken out and put back, and the note gives the steps in order: what to load to start, and what to take out and load, or put back, at each pause. These notes no longer mention changing the layer height. For your own code, `spans` lists the separate runs of such a filament, and a plan read off the project's pauses has `savedPauses`. A toolhead's `filaments` can then list one twice. No converted file changes.
